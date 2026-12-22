/**
 * Real-store proof that an authorization code cannot be a bearer.
 *
 * Issues codes through `grantMcpAuthorization` into Postgres, then calls the
 * MCP route. No store mock and no hand-built access row. Skips when
 * DATABASE_URL is unset.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { POST } from "@/app/api/mcp/route";
import { listMcpAuditForUser } from "@/lib/captain/mcp/mcp-audit";
import {
  exchangeMcpAuthorizationCode,
  grantMcpAuthorization,
} from "@/lib/captain/mcp/mcp-oauth-server";
import {
  findMcpTokenByRaw,
  getMcpOauthClient,
  insertMcpToken,
  upsertMcpGrant,
} from "@/lib/captain/mcp/mcp-oauth-store";
import { type McpScope, mcpResourceUri } from "@/lib/captain/mcp/mcp-shared";
import {
  generateMcpToken,
  hashMcpToken,
} from "@/lib/captain/mcp/mcp-token-crypto";
import {
  createEphemeralCaptainTracker,
  type EphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

const CLIENT_ID = "cursor";
const REDIRECT = "http://localhost:8787/callback";
const VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const SUMMARY_SCOPE = "budget.summary.read" satisfies McpScope;

const ENV_KEYS = [
  "MCP_CONNECTOR_ENABLED",
  "E2E_SKIP_RATE_LIMITS",
  "NEXTAUTH_URL",
  "AUTH_URL",
] as const;

const BUDGET_CALL = {
  jsonrpc: "2.0",
  id: 1,
  method: "tools/call",
  params: {
    name: "get_budget_summary",
    arguments: { year: 2026, month: 11 },
  },
};

const HOLDINGS_CALL = {
  jsonrpc: "2.0",
  id: 2,
  method: "tools/call",
  params: { name: "list_holdings", arguments: {} },
};

type UnauthorizedSnapshot = {
  body: unknown;
  wwwAuthenticate: string | null;
  contentType: string | null;
};

function mcpRequest(body: unknown, bearer?: string): Request {
  const headers = new Headers({ "content-type": "application/json" });
  if (bearer) headers.set("authorization", `Bearer ${bearer}`);
  return new Request("http://localhost:3003/api/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

async function issueCode(
  userId: string,
  options?: { includeArt9?: boolean; scopes?: readonly McpScope[] },
): Promise<string> {
  const issued = await grantMcpAuthorization({
    userId,
    clientId: CLIENT_ID,
    scopes: options?.scopes ?? [SUMMARY_SCOPE],
    includeArt9: options?.includeArt9 ?? false,
    redirectUri: REDIRECT,
    codeChallenge: CHALLENGE,
    codeChallengeMethod: "S256",
    resource: mcpResourceUri(),
  });
  return issued.code;
}

function exchangeCode(code: string) {
  return exchangeMcpAuthorizationCode({
    code,
    clientId: CLIENT_ID,
    codeVerifier: VERIFIER,
    redirectUri: REDIRECT,
    resource: mcpResourceUri(),
  });
}

describe.skipIf(!hasDb)("POST /api/mcp auth-code bearer (real store)", () => {
  const tenants = createEphemeralCaptainTracker();
  const previousEnv = new Map<string, string | undefined>();
  let captain: EphemeralCaptain;
  let missingBearer: UnauthorizedSnapshot;

  beforeAll(async () => {
    for (const key of ENV_KEYS) previousEnv.set(key, process.env[key]);
    process.env.MCP_CONNECTOR_ENABLED = "true";
    process.env.E2E_SKIP_RATE_LIMITS = "true";
    process.env.NEXTAUTH_URL = "http://localhost:3003";
    process.env.AUTH_URL = "http://localhost:3003";

    captain = await tenants.register("mcp-authcode");
    const baseline = await POST(mcpRequest(BUDGET_CALL));
    missingBearer = {
      body: await baseline.json(),
      wwwAuthenticate: baseline.headers.get("www-authenticate"),
      contentType: baseline.headers.get("content-type"),
    };
    expect(baseline.status).toBe(401);
    expect(missingBearer.body).toEqual({
      error: "unauthorized",
      error_description: "A valid access token is required.",
    });
  });

  afterAll(async () => {
    try {
      await tenants.cleanup();
    } finally {
      for (const key of ENV_KEYS) {
        if (!previousEnv.has(key)) continue;
        const value = previousEnv.get(key);
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  });

  async function expectSameUnauthorized(response: Response): Promise<void> {
    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toBe(
      missingBearer.contentType,
    );
    expect(response.headers.get("www-authenticate")).toBe(
      missingBearer.wwwAuthenticate,
    );
    expect(await response.json()).toEqual(missingBearer.body);
  }

  it("rejects a real authorization code, then accepts one exchanged access token", async () => {
    const client = await getMcpOauthClient(CLIENT_ID);
    expect(client?.clientId).toBe(CLIENT_ID);
    expect(client?.redirectUris).toContain(REDIRECT);

    const code = await issueCode(captain.id, { includeArt9: false });
    const issued = await findMcpTokenByRaw(code);
    expect(issued).toMatchObject({
      kind: "access",
      userId: captain.id,
      clientId: CLIENT_ID,
      audience: mcpResourceUri(),
      codeChallenge: CHALLENGE,
      codeChallengeMethod: "S256",
      includeArt9: false,
      scopes: [SUMMARY_SCOPE],
    });

    const denied = await POST(mcpRequest(BUDGET_CALL, code));
    await expectSameUnauthorized(denied);
    const stillLive = await findMcpTokenByRaw(code);
    expect(stillLive).toMatchObject({
      id: issued?.id,
      kind: "access",
      codeChallenge: CHALLENGE,
      codeChallengeMethod: "S256",
      userId: captain.id,
    });

    const exchanged = await exchangeCode(code);
    expect(exchanged.kind).toBe("ok");
    if (exchanged.kind !== "ok") return;

    const replay = await exchangeCode(code);
    expect(replay).toEqual({
      kind: "error",
      error: "invalid_grant",
      description: "Authorization code is invalid or expired.",
    });
    expect(await findMcpTokenByRaw(code)).toBeNull();

    const accessToken = exchanged.response.access_token;
    const access = await findMcpTokenByRaw(accessToken);
    expect(access).toMatchObject({
      kind: "access",
      userId: captain.id,
      clientId: CLIENT_ID,
      audience: mcpResourceUri(),
      codeChallenge: null,
      codeChallengeMethod: null,
      includeArt9: false,
      scopes: [SUMMARY_SCOPE],
    });
    expect(access?.id).not.toBe(issued?.id);

    const accepted = await POST(mcpRequest(BUDGET_CALL, accessToken));
    expect(accepted.status).toBe(200);
    expect(accepted.headers.get("mcp-protocol-version")).toBe("2025-06-18");
    const body = (await accepted.json()) as {
      jsonrpc: string;
      id: number;
      result: {
        content: Array<{ type: string; text: string }>;
        isError?: boolean;
      };
    };
    expect(body.jsonrpc).toBe("2.0");
    expect(body.id).toBe(1);
    expect(body.result.isError).toBeUndefined();
    expect(body.result.content[0]?.type).toBe("text");
    const summary = JSON.parse(body.result.content[0]?.text ?? "") as {
      year: number;
      month: number;
      byCategory: unknown[];
    };
    expect(summary.year).toBe(2026);
    expect(summary.month).toBe(11);
    expect(summary.byCategory).toEqual([]);

    const listed = await POST(
      mcpRequest({ jsonrpc: "2.0", id: 3, method: "tools/list" }, accessToken),
    );
    expect(listed.status).toBe(200);
    const listBody = (await listed.json()) as {
      result: { tools: Array<{ name: string }> };
    };
    expect(listBody.result.tools.map((tool) => tool.name)).toEqual([
      "get_budget_summary",
    ]);
  });

  it.each([
    {
      label: "only codeChallenge",
      codeChallenge: CHALLENGE,
      codeChallengeMethod: null,
    },
    {
      label: "only codeChallengeMethod",
      codeChallenge: null,
      codeChallengeMethod: "S256",
    },
    {
      label: "an empty codeChallenge",
      codeChallenge: "",
      codeChallengeMethod: null,
    },
    {
      label: "an empty codeChallengeMethod",
      codeChallenge: null,
      codeChallengeMethod: "",
    },
  ])(
    "returns 401 for an access row with $label and leaves it unburned",
    async ({ codeChallenge, codeChallengeMethod }) => {
      const grant = await upsertMcpGrant({
        userId: captain.id,
        clientId: CLIENT_ID,
        scopes: [SUMMARY_SCOPE],
        includeArt9: false,
      });
      const raw = generateMcpToken(32);
      await insertMcpToken({
        grantId: grant.id,
        tokenHash: hashMcpToken(raw),
        kind: "access",
        scopes: [SUMMARY_SCOPE],
        audience: mcpResourceUri(),
        codeChallenge,
        codeChallengeMethod,
        expiresAt: new Date(Date.now() + 60_000),
      });

      const before = await findMcpTokenByRaw(raw);
      expect(before).toMatchObject({
        kind: "access",
        codeChallenge,
        codeChallengeMethod,
        userId: captain.id,
      });

      const denied = await POST(mcpRequest(BUDGET_CALL, raw));
      await expectSameUnauthorized(denied);

      const after = await findMcpTokenByRaw(raw);
      expect(after).toMatchObject({
        id: before?.id,
        kind: "access",
        codeChallenge,
        codeChallengeMethod,
        userId: captain.id,
      });
    },
  );

  it("returns 401 for a refresh token presented as a bearer and leaves it live", async () => {
    const grant = await upsertMcpGrant({
      userId: captain.id,
      clientId: CLIENT_ID,
      scopes: [SUMMARY_SCOPE],
      includeArt9: false,
    });
    const raw = generateMcpToken(32);
    await insertMcpToken({
      grantId: grant.id,
      tokenHash: hashMcpToken(raw),
      kind: "refresh",
      scopes: [SUMMARY_SCOPE],
      audience: mcpResourceUri(),
      codeChallenge: null,
      codeChallengeMethod: null,
      expiresAt: new Date(Date.now() + 60_000),
    });

    const denied = await POST(mcpRequest(BUDGET_CALL, raw));
    await expectSameUnauthorized(denied);
    const live = await findMcpTokenByRaw(raw);
    expect(live).toMatchObject({
      kind: "refresh",
      codeChallenge: null,
      codeChallengeMethod: null,
      userId: captain.id,
    });
  });

  it("returns a JSON-RPC scope error for a tool outside the grant", async () => {
    const code = await issueCode(captain.id, {
      scopes: [SUMMARY_SCOPE],
      includeArt9: false,
    });
    const exchanged = await exchangeCode(code);
    expect(exchanged.kind).toBe("ok");
    if (exchanged.kind !== "ok") return;

    const denied = await POST(
      mcpRequest(HOLDINGS_CALL, exchanged.response.access_token),
    );
    expect(denied.status).toBe(200);
    const deniedBody = (await denied.json()) as {
      jsonrpc: string;
      id: number;
      result: {
        isError: boolean;
        content: Array<{ type: string; text: string }>;
        _meta: { "mcp/www_authenticate": string[] };
      };
    };
    expect(deniedBody.jsonrpc).toBe("2.0");
    expect(deniedBody.id).toBe(2);
    expect(deniedBody.result.isError).toBe(true);
    expect(deniedBody.result.content).toEqual([
      {
        type: "text",
        text: "This connection lacks the wealth.holdings.read scope.",
      },
    ]);
    expect(deniedBody.result._meta["mcp/www_authenticate"]).toEqual([
      `${missingBearer.wwwAuthenticate}, scope="wealth.holdings.read"`,
    ]);
  });

  it("binds the exchanged access token to the issuing captain", async () => {
    const other = await tenants.register("mcp-authcode-other");
    const code = await issueCode(other.id, { includeArt9: false });
    const exchanged = await exchangeCode(code);
    expect(exchanged.kind).toBe("ok");
    if (exchanged.kind !== "ok") return;

    const accessToken = exchanged.response.access_token;
    const access = await findMcpTokenByRaw(accessToken);
    expect(access?.userId).toBe(other.id);
    expect(access?.includeArt9).toBe(false);
    expect(access?.userId).not.toBe(captain.id);

    const beforeCaptain = await listMcpAuditForUser(captain.id);
    const beforeOther = await listMcpAuditForUser(other.id);
    const accepted = await POST(mcpRequest(BUDGET_CALL, accessToken));
    expect(accepted.status).toBe(200);

    const afterCaptain = await listMcpAuditForUser(captain.id);
    const afterOther = await listMcpAuditForUser(other.id);
    expect(afterCaptain.map((row) => row.id)).toEqual(
      beforeCaptain.map((row) => row.id),
    );
    expect(afterOther).toHaveLength(beforeOther.length + 1);
    expect(afterOther[0]).toMatchObject({
      clientId: CLIENT_ID,
      tool: "get_budget_summary",
      result: "ok",
    });
  });
});
