import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const findMcpTokenByRaw = vi.fn();
const revokeMcpTokenById = vi.fn();
const commitMcpCodeExchange = vi.fn();
const touchMcpGrant = vi.fn();
const runMcpTool = vi.fn();
const recordMcpAudit = vi.fn();
const assertWithinMcpRateLimit = vi.fn();
const getUserLocale = vi.fn();

vi.mock("@/lib/captain/mcp/mcp-flags", () => ({
  isMcpConnectorEnabled: () => true,
}));
vi.mock("@/lib/captain/mcp/mcp-oauth-store", () => ({
  findMcpTokenByRaw: (...args: unknown[]) => findMcpTokenByRaw(...args),
  revokeMcpTokenById: (...args: unknown[]) => revokeMcpTokenById(...args),
  commitMcpCodeExchange: (...args: unknown[]) => commitMcpCodeExchange(...args),
  touchMcpGrant: (...args: unknown[]) => touchMcpGrant(...args),
  insertMcpToken: vi.fn(),
  getMcpOauthClient: vi.fn(),
  rotateMcpRefreshToken: vi.fn(),
  upsertMcpGrant: vi.fn(),
}));
vi.mock("@/lib/captain/mcp/mcp-tool-registry", () => ({
  mcpToolsForScopes: () => [],
  runMcpTool: (...args: unknown[]) => runMcpTool(...args),
}));
vi.mock("@/lib/captain/mcp/mcp-audit", () => ({
  recordMcpAudit: (...args: unknown[]) => recordMcpAudit(...args),
}));
vi.mock("@/lib/captain/mcp/mcp-rate-limit", () => ({
  assertWithinMcpRateLimit: (...args: unknown[]) =>
    assertWithinMcpRateLimit(...args),
  McpRateLimitError: class McpRateLimitError extends Error {
    retryAfterSeconds = 1;
  },
}));
vi.mock("@/lib/captain/profile/user-settings", () => ({
  getUserLocale: (...args: unknown[]) => getUserLocale(...args),
}));

import { POST } from "@/app/api/mcp/route";
import { exchangeMcpAuthorizationCode } from "@/lib/captain/mcp/mcp-oauth-server";
import type { McpIssuedToken } from "@/lib/captain/mcp/mcp-oauth-store";
import { mcpResourceUri } from "@/lib/captain/mcp/mcp-shared";
import { sealMcpAuthorizationCode } from "@/lib/captain/mcp/mcp-token-crypto";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const REDIRECT = "http://localhost:8787/callback";
const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const STATIC_TOKEN = "static-bearer-token-0123456789ab";

const TOOL_CALL = {
  jsonrpc: "2.0",
  id: 1,
  method: "tools/call",
  params: {
    name: "get_budget_summary",
    arguments: { year: 2026, month: 11 },
  },
};

const tokensByRaw = new Map<string, McpIssuedToken>();

let unauthorizedBody: unknown;
let unauthorizedWww: string | null;
let unauthorizedType: string | null;

function issuedToken(overrides: Partial<McpIssuedToken> = {}): McpIssuedToken {
  return {
    id: "code-1",
    grantId: "grant-1",
    kind: "access",
    scopes: ["budget.summary.read"],
    audience: mcpResourceUri(),
    codeChallenge: CHALLENGE,
    codeChallengeMethod: "S256",
    familyId: null,
    expiresAt: new Date(Date.now() + 60_000),
    userId: USER_ID,
    clientId: "cursor",
    includeArt9: false,
    ...overrides,
  };
}

function dropToken(id: string): McpIssuedToken | null {
  for (const [raw, row] of tokensByRaw) {
    if (row.id !== id) continue;
    tokensByRaw.delete(raw);
    return row;
  }
  return null;
}

function mcpRequest(bearer?: string): Request {
  const headers = new Headers({ "content-type": "application/json" });
  if (bearer) headers.set("authorization", `Bearer ${bearer}`);
  return new Request("http://localhost/api/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify(TOOL_CALL),
  });
}

async function expectUnauthorized(response: Response): Promise<void> {
  expect(response.status).toBe(401);
  expect(response.headers.get("content-type")).toBe(unauthorizedType);
  expect(response.headers.get("www-authenticate")).toBe(unauthorizedWww);
  expect(await response.json()).toEqual(unauthorizedBody);
}

function expectReaderUntouched(): void {
  expect(runMcpTool).not.toHaveBeenCalled();
  expect(revokeMcpTokenById).not.toHaveBeenCalled();
  expect(commitMcpCodeExchange).not.toHaveBeenCalled();
}

describe("POST /api/mcp rejects authorization-code bearers", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    tokensByRaw.clear();
    findMcpTokenByRaw.mockImplementation(async (raw: unknown) => {
      if (typeof raw !== "string") return null;
      const row = tokensByRaw.get(raw);
      return row ? { ...row, scopes: [...row.scopes] } : null;
    });
    revokeMcpTokenById.mockImplementation(async (id: unknown) => {
      return dropToken(String(id)) !== null;
    });
    commitMcpCodeExchange.mockImplementation(async (input: unknown) => {
      const codeId = (input as { codeId?: string }).codeId ?? "";
      const row = dropToken(codeId);
      if (!row) return { ok: false, reason: "used" };
      return { ok: true, scopes: row.scopes };
    });
    runMcpTool.mockResolvedValue({
      result: { content: [{ type: "text", text: "ok" }] },
      rowCount: 1,
    });
    recordMcpAudit.mockResolvedValue(undefined);
    assertWithinMcpRateLimit.mockResolvedValue(undefined);
    getUserLocale.mockResolvedValue("en");
    touchMcpGrant.mockResolvedValue(undefined);

    const baseline = await POST(mcpRequest());
    unauthorizedBody = await baseline.json();
    unauthorizedWww = baseline.headers.get("www-authenticate");
    unauthorizedType = baseline.headers.get("content-type");
    expect(unauthorizedBody).toEqual({
      error: "unauthorized",
      error_description: "A valid access token is required.",
    });
  });

  it("returns 401 for an authorization code bearer and leaves it exchangeable", async () => {
    const code = sealMcpAuthorizationCode(REDIRECT);
    tokensByRaw.set(code, issuedToken());

    const denied = await POST(mcpRequest(code));
    await expectUnauthorized(denied);
    expect(findMcpTokenByRaw).toHaveBeenCalledWith(code);
    expectReaderUntouched();
    expect(tokensByRaw.has(code)).toBe(true);

    const exchanged = await exchangeMcpAuthorizationCode({
      code,
      clientId: "cursor",
      codeVerifier: VERIFIER,
      redirectUri: REDIRECT,
      resource: mcpResourceUri(),
    });
    expect(exchanged.kind).toBe("ok");
    expect(revokeMcpTokenById).not.toHaveBeenCalled();
    expect(commitMcpCodeExchange).toHaveBeenCalledTimes(1);
    expect(commitMcpCodeExchange).toHaveBeenCalledWith(
      expect.objectContaining({ codeId: "code-1", grantId: "grant-1" }),
    );
    expect(runMcpTool).not.toHaveBeenCalled();
  });

  it("accepts the null-PKCE access token from one S256 exchange", async () => {
    const code = sealMcpAuthorizationCode(REDIRECT);
    tokensByRaw.set(code, issuedToken());

    const exchanged = await exchangeMcpAuthorizationCode({
      code,
      clientId: "cursor",
      codeVerifier: VERIFIER,
      redirectUri: REDIRECT,
      resource: mcpResourceUri(),
    });
    expect(exchanged.kind).toBe("ok");
    if (exchanged.kind !== "ok") return;

    const replay = await exchangeMcpAuthorizationCode({
      code,
      clientId: "cursor",
      codeVerifier: VERIFIER,
      redirectUri: REDIRECT,
      resource: mcpResourceUri(),
    });
    expect(replay).toEqual({
      kind: "error",
      error: "invalid_grant",
      description: "Authorization code is invalid or expired.",
    });
    expect(commitMcpCodeExchange).toHaveBeenCalledTimes(1);
    const committed = commitMcpCodeExchange.mock.calls[0]?.[0] as {
      audience: string;
    };
    expect(committed.audience).toBe(mcpResourceUri());

    const accessToken = exchanged.response.access_token;
    tokensByRaw.set(
      accessToken,
      issuedToken({
        id: "access-1",
        codeChallenge: null,
        codeChallengeMethod: null,
        familyId: "family-1",
        audience: committed.audience,
      }),
    );

    const accepted = await POST(mcpRequest(accessToken));
    expect(accepted.status).toBe(200);
    expect(accepted.headers.get("mcp-protocol-version")).toBe("2025-06-18");
    expect(await accepted.json()).toEqual({
      jsonrpc: "2.0",
      id: 1,
      result: { content: [{ type: "text", text: "ok" }] },
    });
    expect(runMcpTool).toHaveBeenCalledTimes(1);
    expect(runMcpTool).toHaveBeenCalledWith(
      "get_budget_summary",
      { year: 2026, month: 11 },
      expect.objectContaining({
        userId: USER_ID,
        includeArt9: false,
        locale: "en",
        personFilter: { kind: "me" },
      }),
      ["budget.summary.read"],
    );
    expect(touchMcpGrant).toHaveBeenCalledWith("grant-1");
  });

  it.each([
    ["only code_challenge", { codeChallengeMethod: null }],
    ["only code_challenge_method", { codeChallenge: null }],
    [
      "an empty code_challenge",
      { codeChallenge: "", codeChallengeMethod: null },
    ],
    [
      "an empty code_challenge_method",
      { codeChallenge: null, codeChallengeMethod: "" },
    ],
  ] as const)(
    "returns 401 for an access row with %s",
    async (_label, overrides) => {
      const code = sealMcpAuthorizationCode(REDIRECT);
      tokensByRaw.set(code, issuedToken(overrides));

      const denied = await POST(mcpRequest(code));
      await expectUnauthorized(denied);
      expect(findMcpTokenByRaw).toHaveBeenCalledWith(code);
      expectReaderUntouched();
      expect(tokensByRaw.has(code)).toBe(true);
    },
  );

  it("rejects a refresh token presented as a bearer", async () => {
    const refresh = "refresh-token-raw";
    tokensByRaw.set(
      refresh,
      issuedToken({
        id: "refresh-1",
        kind: "refresh",
        codeChallenge: null,
        codeChallengeMethod: null,
      }),
    );

    const denied = await POST(mcpRequest(refresh));
    await expectUnauthorized(denied);
    expectReaderUntouched();
  });

  it("still accepts the static bearer", async () => {
    const keys = [
      "MCP_CONNECTOR_STATIC_BEARER_ENABLED",
      "MCP_CONNECTOR_STATIC_BEARER_TOKEN",
      "MCP_CONNECTOR_STATIC_BEARER_USER_ID",
      "MCP_CONNECTOR_STATIC_BEARER_SCOPES",
      "MCP_CONNECTOR_STATIC_BEARER_CLIENT_ID",
    ] as const;
    const previous = new Map(keys.map((key) => [key, process.env[key]]));
    process.env.MCP_CONNECTOR_STATIC_BEARER_ENABLED = "true";
    process.env.MCP_CONNECTOR_STATIC_BEARER_TOKEN = STATIC_TOKEN;
    process.env.MCP_CONNECTOR_STATIC_BEARER_USER_ID = USER_ID;
    process.env.MCP_CONNECTOR_STATIC_BEARER_SCOPES = "budget.summary.read";
    process.env.MCP_CONNECTOR_STATIC_BEARER_CLIENT_ID = "cursor";
    try {
      const accepted = await POST(mcpRequest(STATIC_TOKEN));
      expect(accepted.status).toBe(200);
      expect(findMcpTokenByRaw).not.toHaveBeenCalled();
      expect(runMcpTool).toHaveBeenCalledTimes(1);
      expect(touchMcpGrant).not.toHaveBeenCalled();
    } finally {
      for (const key of keys) {
        const value = previous.get(key);
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });
});
