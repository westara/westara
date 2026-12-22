import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const getMcpOauthClient = vi.fn();
const findMcpTokenByRaw = vi.fn();
const revokeMcpTokenById = vi.fn();
const insertMcpToken = vi.fn();
const commitMcpCodeExchange = vi.fn();
const rotateMcpRefreshToken = vi.fn();

vi.mock("@/lib/captain/mcp/mcp-oauth-store", () => ({
  getMcpOauthClient: (...args: unknown[]) => getMcpOauthClient(...args),
  findMcpTokenByRaw: (...args: unknown[]) => findMcpTokenByRaw(...args),
  revokeMcpTokenById: (...args: unknown[]) => revokeMcpTokenById(...args),
  insertMcpToken: (...args: unknown[]) => insertMcpToken(...args),
  commitMcpCodeExchange: (...args: unknown[]) => commitMcpCodeExchange(...args),
  rotateMcpRefreshToken: (...args: unknown[]) => rotateMcpRefreshToken(...args),
  upsertMcpGrant: vi.fn(),
}));

import {
  exchangeMcpAuthorizationCode,
  refreshMcpAccessToken,
  validateMcpAuthorizationRequest,
} from "@/lib/captain/mcp/mcp-oauth-server";
import { MCP_CODE_CHALLENGE_METHODS } from "@/lib/captain/mcp/mcp-shared";
import {
  mcpAuthorizationCodeMatchesRedirect,
  mcpPkceChallengeS256,
  sealMcpAuthorizationCode,
} from "@/lib/captain/mcp/mcp-token-crypto";

const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const REDIRECT = "http://localhost:8787/callback";

const authorization = {
  clientId: "cursor",
  redirectUri: REDIRECT,
  responseType: "code",
  scope: "budget.summary.read",
  state: "csrf",
  codeChallenge: CHALLENGE,
  codeChallengeMethod: "S256",
  resource: null,
};

describe("S256-only PKCE", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    revokeMcpTokenById.mockResolvedValue(true);
    getMcpOauthClient.mockResolvedValue({
      clientId: "cursor",
      clientName: "Cursor",
      displayName: "Cursor",
      redirectUris: [REDIRECT],
    });
  });

  it("advertises only S256", () => {
    expect(MCP_CODE_CHALLENGE_METHODS).toEqual(["S256"]);
    expect(mcpPkceChallengeS256(VERIFIER)).toBe(CHALLENGE);
  });

  it("rejects code_challenge_method plain", async () => {
    const decision = await validateMcpAuthorizationRequest({
      ...authorization,
      codeChallengeMethod: "plain",
    });
    expect(decision).toEqual({
      kind: "error",
      error: "invalid_request",
      description: "code_challenge_method must be S256.",
    });
  });

  it("rejects a missing code_challenge", async () => {
    const missing = await validateMcpAuthorizationRequest({
      ...authorization,
      codeChallenge: null,
    });
    const blank = await validateMcpAuthorizationRequest({
      ...authorization,
      codeChallenge: "  ",
    });
    expect(missing).toMatchObject({
      kind: "error",
      error: "invalid_request",
      description: "PKCE code_challenge is required.",
    });
    expect(blank).toEqual(missing);
  });

  it("rejects a wrong verifier and a plain challenge at exchange", async () => {
    const code = sealMcpAuthorizationCode(REDIRECT);
    findMcpTokenByRaw.mockResolvedValue(issuedCode("S256", CHALLENGE));

    const wrong = await exchangeMcpAuthorizationCode({
      code,
      clientId: "cursor",
      codeVerifier: "not-the-verifier",
      redirectUri: REDIRECT,
      resource: "",
    });
    expect(wrong).toEqual({
      kind: "error",
      error: "invalid_grant",
      description: "PKCE verification failed.",
    });
    expect(revokeMcpTokenById).toHaveBeenCalledWith("code-1");

    findMcpTokenByRaw.mockResolvedValue(issuedCode("plain", VERIFIER));
    const plain = await exchangeMcpAuthorizationCode({
      code,
      clientId: "cursor",
      codeVerifier: VERIFIER,
      redirectUri: REDIRECT,
      resource: "",
    });
    expect(plain).toEqual({
      kind: "error",
      error: "invalid_grant",
      description: "PKCE verification failed.",
    });
    expect(revokeMcpTokenById).toHaveBeenCalledTimes(2);
  });
});

function issuedCode(method: string, challenge: string) {
  return {
    id: "code-1",
    grantId: "grant-1",
    kind: "access" as const,
    scopes: ["budget.summary.read" as const],
    audience: "http://localhost:3003/api/mcp",
    codeChallenge: challenge,
    codeChallengeMethod: method,
    familyId: null,
    expiresAt: new Date(Date.now() + 60_000),
    userId: "11111111-1111-4111-8111-111111111111",
    clientId: "cursor",
    includeArt9: false,
  };
}

describe("redirect_uri bound at token exchange", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    revokeMcpTokenById.mockResolvedValue(true);
  });

  it("does not put the redirect URI in the authorization code", () => {
    const code = sealMcpAuthorizationCode(REDIRECT);
    const encoded = Buffer.from(REDIRECT, "utf8").toString("base64url");
    expect(code).not.toContain(REDIRECT);
    expect(code).not.toContain(encoded);
    expect(mcpAuthorizationCodeMatchesRedirect(code, REDIRECT)).toBe(true);
    expect(
      mcpAuthorizationCodeMatchesRedirect(code, "https://evil.test/callback"),
    ).toBe(false);
    const swapped = `${code.slice(0, code.indexOf("."))}.${encoded}`;
    expect(mcpAuthorizationCodeMatchesRedirect(swapped, REDIRECT)).toBe(false);
    expect(
      mcpAuthorizationCodeMatchesRedirect(
        swapped,
        "https://evil.test/callback",
      ),
    ).toBe(false);
  });

  it("rejects a mismatched or omitted redirect_uri with invalid_grant", async () => {
    findMcpTokenByRaw.mockResolvedValue(issuedCode("S256", CHALLENGE));
    const code = sealMcpAuthorizationCode(REDIRECT);

    const mismatch = await exchangeMcpAuthorizationCode({
      code,
      clientId: "cursor",
      codeVerifier: VERIFIER,
      redirectUri: `${REDIRECT}/`,
      resource: "",
    });
    expect(mismatch).toEqual({
      kind: "error",
      error: "invalid_grant",
      description: "redirect_uri does not match the authorization request.",
    });

    const omitted = await exchangeMcpAuthorizationCode({
      code,
      clientId: "cursor",
      codeVerifier: VERIFIER,
      redirectUri: "  ",
      resource: "",
    });
    expect(omitted).toEqual({
      kind: "error",
      error: "invalid_grant",
      description: "redirect_uri is required.",
    });

    const unbound = await exchangeMcpAuthorizationCode({
      code: "legacy-code",
      clientId: "cursor",
      codeVerifier: VERIFIER,
      redirectUri: REDIRECT,
      resource: "",
    });
    expect(unbound).toMatchObject({
      kind: "error",
      error: "invalid_grant",
    });
    expect(revokeMcpTokenById).toHaveBeenCalledTimes(3);
    expect(revokeMcpTokenById).toHaveBeenCalledWith("code-1");
    expect(commitMcpCodeExchange).not.toHaveBeenCalled();
  });

  it("burns a failed exchange so the same code cannot be retried", async () => {
    revokeMcpTokenById.mockImplementation(async () => {
      findMcpTokenByRaw.mockResolvedValue(null);
      return true;
    });

    const wrongCode = sealMcpAuthorizationCode(REDIRECT);
    findMcpTokenByRaw.mockResolvedValueOnce(issuedCode("S256", CHALLENGE));
    const wrongVerifier = await exchangeMcpAuthorizationCode({
      code: wrongCode,
      clientId: "cursor",
      codeVerifier: "not-the-verifier",
      redirectUri: REDIRECT,
      resource: "",
    });
    expect(wrongVerifier).toEqual({
      kind: "error",
      error: "invalid_grant",
      description: "PKCE verification failed.",
    });
    expect(revokeMcpTokenById).toHaveBeenCalledWith("code-1");

    const retryVerifier = await exchangeMcpAuthorizationCode({
      code: wrongCode,
      clientId: "cursor",
      codeVerifier: VERIFIER,
      redirectUri: REDIRECT,
      resource: "",
    });
    expect(retryVerifier).toEqual({
      kind: "error",
      error: "invalid_grant",
      description: "Authorization code is invalid or expired.",
    });

    const mismatchCode = sealMcpAuthorizationCode(REDIRECT);
    findMcpTokenByRaw.mockResolvedValueOnce(issuedCode("S256", CHALLENGE));
    const mismatch = await exchangeMcpAuthorizationCode({
      code: mismatchCode,
      clientId: "cursor",
      codeVerifier: VERIFIER,
      redirectUri: `${REDIRECT}/`,
      resource: "",
    });
    expect(mismatch).toEqual({
      kind: "error",
      error: "invalid_grant",
      description: "redirect_uri does not match the authorization request.",
    });

    const retryRedirect = await exchangeMcpAuthorizationCode({
      code: mismatchCode,
      clientId: "cursor",
      codeVerifier: VERIFIER,
      redirectUri: REDIRECT,
      resource: "",
    });
    expect(retryRedirect).toEqual({
      kind: "error",
      error: "invalid_grant",
      description: "Authorization code is invalid or expired.",
    });
    expect(insertMcpToken).not.toHaveBeenCalled();
    expect(commitMcpCodeExchange).not.toHaveBeenCalled();
  });

  it("exchanges a code when the redirect_uri matches the sealed value", async () => {
    findMcpTokenByRaw.mockResolvedValue(issuedCode("S256", CHALLENGE));
    commitMcpCodeExchange.mockResolvedValue({
      ok: true,
      scopes: ["budget.summary.read"],
    });

    const outcome = await exchangeMcpAuthorizationCode({
      code: sealMcpAuthorizationCode(REDIRECT),
      clientId: "cursor",
      codeVerifier: VERIFIER,
      redirectUri: ` ${REDIRECT} `,
      resource: "",
    });
    expect(outcome.kind).toBe("ok");
    if (outcome.kind !== "ok") return;
    expect(outcome.response.scope).toBe("budget.summary.read");
    expect(revokeMcpTokenById).not.toHaveBeenCalled();
    expect(commitMcpCodeExchange).toHaveBeenCalledWith(
      expect.objectContaining({
        codeId: "code-1",
        grantId: "grant-1",
        familyId: expect.stringMatching(
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
        ),
      }),
    );
  });

  it("does not continue a failed check when the code was already burned", async () => {
    findMcpTokenByRaw.mockResolvedValue(issuedCode("S256", CHALLENGE));
    revokeMcpTokenById.mockResolvedValue(false);

    const outcome = await exchangeMcpAuthorizationCode({
      code: sealMcpAuthorizationCode(REDIRECT),
      clientId: "cursor",
      codeVerifier: "not-the-verifier",
      redirectUri: REDIRECT,
      resource: "",
    });
    expect(outcome).toEqual({
      kind: "error",
      error: "invalid_grant",
      description: "Authorization code is invalid or expired.",
    });
    expect(commitMcpCodeExchange).not.toHaveBeenCalled();
  });

  it("lets exactly one of two concurrent exchanges succeed", async () => {
    const code = sealMcpAuthorizationCode(REDIRECT);
    findMcpTokenByRaw.mockResolvedValue(issuedCode("S256", CHALLENGE));

    let entered = 0;
    let releaseSecond: () => void = () => {};
    const secondEntered = new Promise<void>((resolve) => {
      releaseSecond = resolve;
    });
    commitMcpCodeExchange.mockImplementation(async () => {
      entered += 1;
      if (entered === 1) {
        await secondEntered;
        return { ok: true, scopes: ["budget.summary.read"] };
      }
      releaseSecond();
      return { ok: false, reason: "used" };
    });

    const [first, second] = await Promise.all([
      exchangeMcpAuthorizationCode({
        code,
        clientId: "cursor",
        codeVerifier: VERIFIER,
        redirectUri: REDIRECT,
        resource: "",
      }),
      exchangeMcpAuthorizationCode({
        code,
        clientId: "cursor",
        codeVerifier: VERIFIER,
        redirectUri: REDIRECT,
        resource: "",
      }),
    ]);

    const outcomes = [first, second];
    expect(outcomes.filter((outcome) => outcome.kind === "ok")).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome.kind === "error")).toEqual([
      {
        kind: "error",
        error: "invalid_grant",
        description: "Authorization code is invalid or expired.",
      },
    ]);
    expect(commitMcpCodeExchange).toHaveBeenCalledTimes(2);
    expect(revokeMcpTokenById).not.toHaveBeenCalled();
    expect(insertMcpToken).not.toHaveBeenCalled();
  });

  it("names a refresh token that belongs to another client", async () => {
    rotateMcpRefreshToken.mockResolvedValue({
      ok: false,
      reason: "wrong_client",
    });
    const outcome = await refreshMcpAccessToken({
      refreshToken: "refresh-1",
      clientId: "cursor",
      resource: "",
    });
    expect(outcome).toEqual({
      kind: "error",
      error: "invalid_grant",
      description: "Refresh token was issued to another client.",
    });
  });
});
