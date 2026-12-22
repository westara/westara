import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));

const getMcpOauthClient = vi.fn();
const findMcpTokenByRaw = vi.fn();
const revokeMcpTokenById = vi.fn();
const commitMcpCodeExchange = vi.fn();
const rotateMcpRefreshToken = vi.fn();

vi.mock("@/lib/captain/mcp/mcp-oauth-store", () => ({
  getMcpOauthClient: (...args: unknown[]) => getMcpOauthClient(...args),
  findMcpTokenByRaw: (...args: unknown[]) => findMcpTokenByRaw(...args),
  revokeMcpTokenById: (...args: unknown[]) => revokeMcpTokenById(...args),
  insertMcpToken: vi.fn(),
  commitMcpCodeExchange: (...args: unknown[]) => commitMcpCodeExchange(...args),
  rotateMcpRefreshToken: (...args: unknown[]) => rotateMcpRefreshToken(...args),
  upsertMcpGrant: vi.fn(),
}));

import { resetMcpCimdCacheForTests } from "@/lib/captain/mcp/mcp-cimd";
import {
  exchangeMcpAuthorizationCode,
  refreshMcpAccessToken,
  validateMcpAuthorizationRequest,
} from "@/lib/captain/mcp/mcp-oauth-server";
import { sealMcpAuthorizationCode } from "@/lib/captain/mcp/mcp-token-crypto";

const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

const CLAUDE = "https://claude.ai/oauth/mcp-oauth-client-metadata";
const CLAUDE_CB = "https://claude.ai/api/mcp/auth_callback";
const CLAUDE_CODE = "https://claude.ai/oauth/claude-code-client-metadata";
const CHATGPT = "https://chatgpt.com/oauth/client.json";
const CHATGPT_CB = "https://chatgpt.com/connector_platform_oauth_redirect";

/** Vendor documents as fetched 2026-12-06 (trimmed to the fields we read). */
const DOCS: Record<string, unknown> = {
  [CLAUDE]: {
    client_id: CLAUDE,
    redirect_uris: [CLAUDE_CB],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  },
  [CLAUDE_CODE]: {
    client_id: CLAUDE_CODE,
    redirect_uris: ["http://localhost/callback", "http://127.0.0.1/callback"],
    token_endpoint_auth_method: "none",
  },
  [CHATGPT]: {
    client_id: CHATGPT,
    redirect_uris: [CHATGPT_CB],
    token_endpoint_auth_method: "private_key_jwt",
    token_endpoint_auth_methods_supported: ["none", "private_key_jwt"],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  },
};

const fetchMock = vi.fn(async (input: string | URL | Request) => {
  const url = String(input);
  const doc = DOCS[url];
  if (!doc) return new Response("not found", { status: 404 });
  return new Response(JSON.stringify(doc), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
});

function request(clientId: string, redirectUri: string) {
  return {
    clientId,
    redirectUri,
    responseType: "code",
    scope: "budget.summary.read wealth.net_worth.read",
    state: "csrf",
    codeChallenge: CHALLENGE,
    codeChallengeMethod: "S256",
    resource: null,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetMcpCimdCacheForTests();
  vi.stubGlobal("fetch", fetchMock);
  revokeMcpTokenById.mockResolvedValue(true);
  getMcpOauthClient.mockResolvedValue({
    clientId: "cursor",
    clientName: "Cursor",
    displayName: "Cursor",
    redirectUris: ["http://localhost:8787/callback"],
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("authorize with a CIMD client", () => {
  it.each([
    ["Claude", CLAUDE, CLAUDE_CB],
    ["ChatGPT", CHATGPT, CHATGPT_CB],
    [
      "Claude Code (ephemeral loopback port)",
      CLAUDE_CODE,
      "http://localhost:3118/callback",
    ],
    ["Claude Code (127.0.0.1)", CLAUDE_CODE, "http://127.0.0.1:53682/callback"],
  ])(
    "reaches consent for %s without a DB row",
    async (_label, clientId, redirect) => {
      const decision = await validateMcpAuthorizationRequest(
        request(clientId, redirect),
      );
      expect(decision).toEqual({
        kind: "consent",
        clientId,
        scopes: ["budget.summary.read", "wealth.net_worth.read"],
        state: "csrf",
        resource: null,
      });
      expect(getMcpOauthClient).not.toHaveBeenCalled();
      expect(fetchMock).toHaveBeenCalledTimes(1);
    },
  );

  it("is a hard error on a redirect the document does not list", async () => {
    const decision = await validateMcpAuthorizationRequest(
      request(CLAUDE, "https://evil.example/callback"),
    );
    expect(decision).toEqual({
      kind: "error",
      error: "invalid_request",
      description: "redirect_uri does not match a registered value.",
    });
  });

  it("does not apply the loopback port rule to Claude's hosted callback", async () => {
    const decision = await validateMcpAuthorizationRequest(
      request(CLAUDE, "https://claude.ai:8443/api/mcp/auth_callback"),
    );
    expect(decision).toMatchObject({ kind: "error", error: "invalid_request" });
  });

  it("answers invalid_client with generic text when the document fails", async () => {
    const decision = await validateMcpAuthorizationRequest(
      request("https://claude.ai/oauth/missing", CLAUDE_CB),
    );
    expect(decision).toEqual({
      kind: "error",
      error: "invalid_client",
      description: "Client metadata could not be verified.",
    });
  });

  it("never fetches an unlisted host or the metadata IP", async () => {
    for (const id of [
      "https://evil.example/client.json",
      "https://169.254.169.254/latest/meta-data",
      "http://claude.ai/oauth/mcp-oauth-client-metadata",
    ]) {
      const decision = await validateMcpAuthorizationRequest(
        request(id, CLAUDE_CB),
      );
      expect(decision).toMatchObject({
        kind: "error",
        error: "invalid_client",
      });
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getMcpOauthClient).not.toHaveBeenCalled();
  });

  it("still requires PKCE S256 for a CIMD client", async () => {
    const decision = await validateMcpAuthorizationRequest({
      ...request(CLAUDE, CLAUDE_CB),
      codeChallengeMethod: "plain",
    });
    expect(decision).toMatchObject({ kind: "error", error: "invalid_request" });
  });
});

describe("static clients are unchanged", () => {
  it("looks up a plain id in the DB and never fetches", async () => {
    const decision = await validateMcpAuthorizationRequest(
      request("cursor", "http://localhost:8787/callback"),
    );
    expect(decision).toMatchObject({ kind: "consent", clientId: "cursor" });
    expect(getMcpOauthClient).toHaveBeenCalledWith("cursor");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps exact matching for static loopback entries (no port rule)", async () => {
    const decision = await validateMcpAuthorizationRequest(
      request("cursor", "http://localhost:9999/callback"),
    );
    expect(decision).toMatchObject({ kind: "error", error: "invalid_request" });
  });

  it("still answers Unknown client for a missing row", async () => {
    getMcpOauthClient.mockResolvedValue(null);
    const decision = await validateMcpAuthorizationRequest(
      request("nope", "https://x.test/cb"),
    );
    expect(decision).toEqual({
      kind: "error",
      error: "invalid_client",
      description: "Unknown client.",
    });
  });
});

describe("token and refresh for a CIMD client do not refetch", () => {
  function issuedCode(clientId: string) {
    return {
      id: "code-1",
      grantId: "grant-1",
      kind: "access" as const,
      scopes: ["budget.summary.read" as const],
      audience: "http://localhost:3003/api/mcp",
      codeChallenge: CHALLENGE,
      codeChallengeMethod: "S256",
      familyId: null,
      expiresAt: new Date(Date.now() + 60_000),
      userId: "11111111-1111-4111-8111-111111111111",
      clientId,
      includeArt9: false,
    };
  }

  it("exchanges a code sealed to the ephemeral loopback redirect", async () => {
    const redirect = "http://localhost:3118/callback";
    findMcpTokenByRaw.mockResolvedValue(issuedCode(CLAUDE_CODE));
    commitMcpCodeExchange.mockResolvedValue({
      ok: true,
      scopes: ["budget.summary.read"],
    });
    const outcome = await exchangeMcpAuthorizationCode({
      code: sealMcpAuthorizationCode(redirect),
      clientId: CLAUDE_CODE,
      codeVerifier: VERIFIER,
      redirectUri: redirect,
      resource: "",
    });
    expect(outcome.kind).toBe("ok");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("burns the code when another client id presents it", async () => {
    findMcpTokenByRaw.mockResolvedValue(issuedCode(CLAUDE));
    const outcome = await exchangeMcpAuthorizationCode({
      code: sealMcpAuthorizationCode(CLAUDE_CB),
      clientId: CHATGPT,
      codeVerifier: VERIFIER,
      redirectUri: CLAUDE_CB,
      resource: "",
    });
    expect(outcome).toEqual({
      kind: "error",
      error: "invalid_grant",
      description: "Authorization code was issued to another client.",
    });
    expect(revokeMcpTokenById).toHaveBeenCalledWith("code-1");
  });

  it("refreshes with the URL client id and no fetch", async () => {
    rotateMcpRefreshToken.mockResolvedValue({
      ok: true,
      scopes: ["budget.summary.read"],
    });
    const outcome = await refreshMcpAccessToken({
      refreshToken: "r".repeat(43),
      clientId: CHATGPT,
      resource: "",
    });
    expect(outcome.kind).toBe("ok");
    expect(rotateMcpRefreshToken).toHaveBeenCalledWith(
      expect.objectContaining({ clientId: CHATGPT }),
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
