import "server-only";

import { resolveMcpCimdClient } from "@/lib/captain/mcp/mcp-cimd";
import {
  isMcpCimdClientIdCandidate,
  matchMcpCimdRedirectUri,
} from "@/lib/captain/mcp/mcp-cimd-shared";
import {
  commitMcpCodeExchange,
  findMcpTokenByRaw,
  getMcpOauthClient,
  insertMcpToken,
  revokeMcpTokenById,
  rotateMcpRefreshToken,
  upsertMcpGrant,
} from "@/lib/captain/mcp/mcp-oauth-store";
import {
  type McpRedirectMatch,
  matchMcpRedirectUri,
} from "@/lib/captain/mcp/mcp-redirect-shared";
import {
  MCP_ACCESS_TOKEN_TTL_MS,
  MCP_REFRESH_TOKEN_TTL_MS,
  type McpScope,
  mcpAudienceMatches,
  parseMcpScopes,
} from "@/lib/captain/mcp/mcp-shared";
import {
  generateMcpFamilyId,
  generateMcpToken,
  hashMcpToken,
  mcpAuthorizationCodeMatchesRedirect,
  sealMcpAuthorizationCode,
  verifyMcpPkceChallenge,
} from "@/lib/captain/mcp/mcp-token-crypto";

export type McpAuthorizationRequest = {
  clientId: string;
  redirectUri: string;
  responseType: string;
  scope: string;
  state: string | null;
  codeChallenge: string | null;
  codeChallengeMethod: string | null;
  resource: string | null;
};

export type McpAuthorizationDecision =
  | { kind: "error"; error: string; description: string }
  | {
      kind: "consent";
      clientId: string;
      scopes: McpScope[];
      state: string | null;
      resource: string | null;
    };

type ResolvedMcpClient =
  | {
      ok: true;
      clientId: string;
      matchRedirect: (redirectUri: string) => McpRedirectMatch;
    }
  | { ok: false; error: string; description: string };

/**
 * A URL client_id is a Client ID Metadata Document (CIMD) client; anything
 * else is a pre-registered row, looked up exactly as before.
 */
async function resolveMcpClient(clientId: string): Promise<ResolvedMcpClient> {
  if (isMcpCimdClientIdCandidate(clientId)) {
    const cimd = await resolveMcpCimdClient(clientId);
    if (!cimd.ok) {
      return cimd.reason === "rate_limited"
        ? {
            ok: false,
            error: "temporarily_unavailable",
            description: "Try again in a minute.",
          }
        : {
            ok: false,
            error: "invalid_client",
            description: "Client metadata could not be verified.",
          };
    }
    const { redirectUris } = cimd.client;
    return {
      ok: true,
      clientId: cimd.client.clientId,
      matchRedirect: (uri) => matchMcpCimdRedirectUri(redirectUris, uri),
    };
  }
  const client = await getMcpOauthClient(clientId);
  if (!client) {
    return {
      ok: false,
      error: "invalid_client",
      description: "Unknown client.",
    };
  }
  // Empty redirect_uris denies every redirect. Register from Ops or the
  // service-role SQL on matchMcpRedirectUri. Exact match only. The
  // description does not list the allowlist.
  return {
    ok: true,
    clientId: client.clientId,
    matchRedirect: (uri) => matchMcpRedirectUri(client.redirectUris, uri),
  };
}

/**
 * Validate an authorization request before the consent screen.
 *
 * Redirect URI must match the client's registered values exactly (OAuth 2.1
 * exact matching; CIMD loopback entries match on any port). A mismatch is a
 * hard error — never a redirect, so an attacker cannot use our endpoint as
 * an open redirector.
 */
export async function validateMcpAuthorizationRequest(
  request: McpAuthorizationRequest,
): Promise<McpAuthorizationDecision> {
  const client = await resolveMcpClient(request.clientId);
  if (!client.ok) {
    return {
      kind: "error",
      error: client.error,
      description: client.description,
    };
  }
  if (request.responseType !== "code") {
    return {
      kind: "error",
      error: "unsupported_response_type",
      description: "Only the authorization code flow is supported.",
    };
  }
  if (!request.codeChallenge?.trim()) {
    return {
      kind: "error",
      error: "invalid_request",
      description: "PKCE code_challenge is required.",
    };
  }
  const method = (request.codeChallengeMethod ?? "").trim().toLowerCase();
  if (method !== "s256") {
    return {
      kind: "error",
      error: "invalid_request",
      description: "code_challenge_method must be S256.",
    };
  }
  const redirect = client.matchRedirect(request.redirectUri);
  if (!redirect.ok) {
    return {
      kind: "error",
      error: redirect.error,
      description: redirect.description,
    };
  }
  if (!mcpAudienceMatches(request.resource)) {
    return {
      kind: "error",
      error: "invalid_target",
      description: "resource does not match this server.",
    };
  }
  const scopes = parseMcpScopes(request.scope);
  if (scopes.length === 0) {
    return {
      kind: "error",
      error: "invalid_scope",
      description: "No known scope requested.",
    };
  }
  return {
    kind: "consent",
    clientId: client.clientId,
    scopes,
    state: request.state,
    resource: request.resource,
  };
}

/** Grant the scopes the captain ticked and mint an authorization code. */
export async function grantMcpAuthorization(input: {
  userId: string;
  clientId: string;
  scopes: readonly McpScope[];
  includeArt9: boolean;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  resource: string;
}): Promise<{ code: string; expiresInSeconds: number }> {
  const grant = await upsertMcpGrant({
    userId: input.userId,
    clientId: input.clientId,
    scopes: input.scopes,
    includeArt9: input.includeArt9,
  });

  const redirectUri = input.redirectUri.trim();
  if (!redirectUri) {
    throw new Error("redirect_uri is required to issue an authorization code.");
  }
  const code = sealMcpAuthorizationCode(redirectUri);
  await insertMcpToken({
    grantId: grant.id,
    tokenHash: hashMcpToken(code),
    kind: "access",
    scopes: input.scopes,
    audience: input.resource,
    codeChallenge: input.codeChallenge,
    codeChallengeMethod: input.codeChallengeMethod,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  });
  return { code, expiresInSeconds: 300 };
}

export type McpTokenResponse = {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token?: string;
  scope: string;
};

export type McpTokenOutcome =
  | { kind: "ok"; response: McpTokenResponse }
  | { kind: "error"; error: string; description: string };

/**
 * Exchange an authorization code for an access token + refresh token.
 *
 * PKCE is verified against the challenge stored with the code. The
 * presented redirect_uri is hashed and compared to the hash sealed into
 * the code at grant time (RFC 6749 §4.1.3). The URI is not recoverable
 * from the code. The code is single-use. Burning it is one conditional
 * update. Only the exchange that revokes the row continues, on a failed
 * check and on a successful exchange.
 */
export async function exchangeMcpAuthorizationCode(input: {
  code: string;
  clientId: string;
  codeVerifier: string;
  redirectUri: string;
  resource: string;
}): Promise<McpTokenOutcome> {
  function usedCode(): McpTokenOutcome {
    return {
      kind: "error",
      error: "invalid_grant",
      description: "Authorization code is invalid or expired.",
    };
  }

  const codeToken = await findMcpTokenByRaw(input.code);
  if (codeToken?.kind !== "access") return usedCode();
  const foundCode = codeToken;

  async function claimFoundCode(): Promise<boolean> {
    return revokeMcpTokenById(foundCode.id);
  }

  async function burnFoundCode(description: string): Promise<McpTokenOutcome> {
    if (!(await claimFoundCode())) return usedCode();
    return {
      kind: "error",
      error: "invalid_grant",
      description,
    };
  }

  if (codeToken.clientId !== input.clientId) {
    return burnFoundCode("Authorization code was issued to another client.");
  }
  const presentedRedirect = input.redirectUri.trim();
  if (
    !presentedRedirect ||
    !mcpAuthorizationCodeMatchesRedirect(input.code, presentedRedirect)
  ) {
    return burnFoundCode(
      presentedRedirect
        ? "redirect_uri does not match the authorization request."
        : "redirect_uri is required.",
    );
  }
  if (!codeToken.codeChallenge) {
    return burnFoundCode("Authorization code has no PKCE challenge.");
  }
  const pkceOk = verifyMcpPkceChallenge({
    method: codeToken.codeChallengeMethod,
    challenge: codeToken.codeChallenge,
    verifier: input.codeVerifier,
    s256Only: true,
  });
  if (!pkceOk) {
    return burnFoundCode("PKCE verification failed.");
  }

  const accessToken = generateMcpToken(32);
  const refreshToken = generateMcpToken(32);
  const familyId = generateMcpFamilyId();
  const committed = await commitMcpCodeExchange({
    codeId: codeToken.id,
    grantId: codeToken.grantId,
    audience: input.resource,
    accessTokenHash: hashMcpToken(accessToken),
    refreshTokenHash: hashMcpToken(refreshToken),
    accessExpiresAt: new Date(Date.now() + MCP_ACCESS_TOKEN_TTL_MS),
    refreshExpiresAt: new Date(Date.now() + MCP_REFRESH_TOKEN_TTL_MS),
    familyId,
  });
  if (!committed.ok) {
    return {
      kind: "error",
      error: "invalid_grant",
      description:
        committed.reason === "grant_revoked"
          ? "Grant was revoked."
          : "Authorization code is invalid or expired.",
    };
  }

  return {
    kind: "ok",
    response: {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: Math.floor(MCP_ACCESS_TOKEN_TTL_MS / 1000),
      refresh_token: refreshToken,
      scope: committed.scopes.join(" "),
    },
  };
}

/** Exchange a refresh token for a new access token + rotated refresh token. */
export async function refreshMcpAccessToken(input: {
  refreshToken: string;
  clientId: string;
  resource: string;
}): Promise<McpTokenOutcome> {
  const accessToken = generateMcpToken(32);
  const refreshToken = generateMcpToken(32);
  const rotated = await rotateMcpRefreshToken({
    raw: input.refreshToken,
    clientId: input.clientId,
    audience: input.resource,
    accessTokenHash: hashMcpToken(accessToken),
    refreshTokenHash: hashMcpToken(refreshToken),
    accessExpiresAt: new Date(Date.now() + MCP_ACCESS_TOKEN_TTL_MS),
    refreshExpiresAt: new Date(Date.now() + MCP_REFRESH_TOKEN_TTL_MS),
  });
  if (!rotated.ok) {
    return {
      kind: "error",
      error: "invalid_grant",
      description:
        rotated.reason === "wrong_client"
          ? "Refresh token was issued to another client."
          : "Refresh token is invalid or expired.",
    };
  }

  return {
    kind: "ok",
    response: {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: Math.floor(MCP_ACCESS_TOKEN_TTL_MS / 1000),
      refresh_token: refreshToken,
      scope: rotated.scopes.join(" "),
    },
  };
}

/** Revoke a token (RFC 7009 style). */
export async function revokeMcpToken(input: {
  token: string;
  clientId: string;
}): Promise<{ revoked: boolean }> {
  const existing = await findMcpTokenByRaw(input.token);
  if (!existing) return { revoked: false };
  if (existing.clientId !== input.clientId) return { revoked: false };
  const revoked = await revokeMcpTokenById(existing.id);
  return { revoked };
}
