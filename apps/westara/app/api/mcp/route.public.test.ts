import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

vi.mock("server-only", () => ({}));

const findMcpTokenByRaw = vi.fn();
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
  touchMcpGrant: (...args: unknown[]) => touchMcpGrant(...args),
  revokeMcpTokenById: vi.fn(),
  commitMcpCodeExchange: vi.fn(),
  insertMcpToken: vi.fn(),
  getMcpOauthClient: vi.fn(),
  rotateMcpRefreshToken: vi.fn(),
  upsertMcpGrant: vi.fn(),
}));
vi.mock("@/lib/captain/mcp/mcp-tool-registry", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/captain/mcp/mcp-tool-registry")
  >("@/lib/captain/mcp/mcp-tool-registry");
  return {
    ...actual,
    runMcpTool: (...args: unknown[]) => runMcpTool(...args),
  };
});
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

const consumeAuthRateLimit = vi.fn();

vi.mock("@/lib/auth/throttle", () => ({
  consumeAuthRateLimit: (...args: unknown[]) => consumeAuthRateLimit(...args),
  AuthRateLimitError: class AuthRateLimitError extends Error {
    readonly retryAfterMs: number;
    constructor(retryAfterMs: number) {
      super("RATE_LIMITED");
      this.name = "AuthRateLimitError";
      this.retryAfterMs = retryAfterMs;
    }
  },
}));

import { WESTARA_PRODUCT_VERSION } from "@captain/brand-shared";
import { POST } from "@/app/api/mcp/route";
import type { McpIssuedToken } from "@/lib/captain/mcp/mcp-oauth-store";
import {
  MCP_ANONYMOUS_MAX_BODY_BYTES,
  MCP_TOOL_SCOPE,
  mcpPublicOrigin,
  mcpResourceUri,
} from "@/lib/captain/mcp/mcp-shared";
import { MCP_TOOL_DESCRIPTORS } from "@/lib/captain/mcp/mcp-tool-registry";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const REQUEST_ID = "reqsentinelabc12345";
const SENTINEL_VALUE = "mcp-test-sentinel-value-9f3c2e1a";
const FAKE_DATABASE_URL =
  "postgres://mcp_test_sentinel:mcp_test_sentinel@db.invalid:5432/mcp_test_sentinel";
const FAKE_INTEGRATION_KEY = "mcp_test_sentinel_integration_key";
const FAKE_BOOK_KEY = "mcp_test_sentinel_book_key";

const ENV_KEYS = [
  "MCP_TEST_SENTINEL_PUBLIC",
  "DATABASE_URL",
  "INTEGRATION_SECRETS_KEY",
  "BOOK_SECRETS_KEY",
  "MCP_CONNECTOR_URL",
] as const;

const previousEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

/** Pinned for MCP_CONNECTOR_URL = https://mcp-public-test.invalid. */
const WWW_AUTHENTICATE =
  'Bearer resource_metadata="https://mcp-public-test.invalid/.well-known/oauth-protected-resource/api/mcp"';

function mcpPost(body: unknown, authorization?: string): Request {
  const headers = new Headers({
    "content-type": "application/json",
    "x-request-id": REQUEST_ID,
  });
  if (authorization !== undefined) headers.set("authorization", authorization);
  return new Request("http://localhost/api/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function anonymousRequest(options: {
  text: string;
  contentLength?: string;
  onText?: () => void;
}): Request {
  const headers = new Headers({
    "content-type": "application/json",
    "x-request-id": REQUEST_ID,
  });
  if (options.contentLength !== undefined) {
    headers.set("content-length", options.contentLength);
  }
  return {
    headers,
    text: async () => {
      options.onText?.();
      return options.text;
    },
  } as Request;
}

function expectSideEffectsUntouched(): void {
  expect(findMcpTokenByRaw).not.toHaveBeenCalled();
  expect(recordMcpAudit).not.toHaveBeenCalled();
  expect(assertWithinMcpRateLimit).not.toHaveBeenCalled();
  expect(runMcpTool).not.toHaveBeenCalled();
  expect(touchMcpGrant).not.toHaveBeenCalled();
  expect(getUserLocale).not.toHaveBeenCalled();
}

function assertPublicPayload(serialized: string): void {
  const forbidden = [
    SENTINEL_VALUE,
    FAKE_DATABASE_URL,
    FAKE_INTEGRATION_KEY,
    FAKE_BOOK_KEY,
    "MCP_TEST_SENTINEL_PUBLIC",
    "DATABASE_URL",
    "INTEGRATION_SECRETS_KEY",
    "BOOK_SECRETS_KEY",
    REQUEST_ID,
    "requestId",
    USER_ID,
    mcpPublicOrigin(),
  ];
  for (const needle of forbidden) {
    expect(serialized).not.toContain(needle);
  }
  expect(serialized).not.toMatch(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
  );
  expect(serialized).not.toMatch(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
}

async function readPublicResponse(
  response: Response,
): Promise<{ body: string; dump: string }> {
  const body = await response.text();
  const headers = [...response.headers.entries()]
    .map(([key, value]) => `${key}: ${value}`)
    .join("\n");
  return { body, dump: `${body}\n${headers}` };
}

describe("POST /api/mcp public discovery", () => {
  beforeAll(() => {
    for (const key of ENV_KEYS) {
      const current = process.env[key];
      if (current !== undefined) previousEnv[key] = current;
    }
    process.env.MCP_TEST_SENTINEL_PUBLIC = SENTINEL_VALUE;
    process.env.DATABASE_URL = FAKE_DATABASE_URL;
    process.env.INTEGRATION_SECRETS_KEY = FAKE_INTEGRATION_KEY;
    process.env.BOOK_SECRETS_KEY = FAKE_BOOK_KEY;
    process.env.MCP_CONNECTOR_URL = "https://mcp-public-test.invalid";
  });

  afterAll(() => {
    for (const key of ENV_KEYS) {
      const prior = previousEnv[key];
      if (prior === undefined) delete process.env[key];
      else process.env[key] = prior;
    }
  });

  beforeEach(() => {
    vi.clearAllMocks();
    findMcpTokenByRaw.mockResolvedValue(null);
    recordMcpAudit.mockResolvedValue(undefined);
    assertWithinMcpRateLimit.mockResolvedValue(undefined);
    getUserLocale.mockResolvedValue("en");
    touchMcpGrant.mockResolvedValue(undefined);
    consumeAuthRateLimit.mockResolvedValue(undefined);
    runMcpTool.mockResolvedValue({
      result: { content: [{ type: "text", text: "ok" }] },
      rowCount: 1,
    });
  });

  it("answers initialize, tools/list, and ping without a token or a lookup", async () => {
    const initialize = await POST(
      mcpPost({ jsonrpc: "2.0", id: 1, method: "initialize" }),
    );
    expect(initialize.status).toBe(200);
    const initializeRead = await readPublicResponse(initialize);
    assertPublicPayload(initializeRead.dump);
    expect(JSON.parse(initializeRead.body)).toEqual({
      jsonrpc: "2.0",
      id: 1,
      result: {
        protocolVersion: "2025-06-18",
        capabilities: { tools: { listChanged: false } },
        serverInfo: {
          name: "westara",
          title: "Westara Software",
          version: WESTARA_PRODUCT_VERSION,
        },
      },
    });

    const listed = await POST(
      mcpPost({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
    );
    expect(listed.status).toBe(200);
    const listedRead = await readPublicResponse(listed);
    assertPublicPayload(listedRead.dump);
    const listedBody = JSON.parse(listedRead.body) as {
      result: {
        tools: Array<{
          name: string;
          title: string;
          annotations: Record<string, unknown>;
        }>;
      };
    };
    expect(listedBody.result.tools).toHaveLength(17);
    const names = listedBody.result.tools.map((tool) => tool.name);
    expect(new Set(names).size).toBe(17);
    for (const tool of listedBody.result.tools) {
      expect(tool.title.length).toBeGreaterThan(0);
      expect(tool.annotations).toEqual({
        title: tool.title,
        ...READ_ONLY_ANNOTATIONS,
      });
    }

    const ping = await POST(mcpPost({ jsonrpc: "2.0", id: 3, method: "ping" }));
    expect(ping.status).toBe(200);
    const pingRead = await readPublicResponse(ping);
    assertPublicPayload(pingRead.dump);
    expect(JSON.parse(pingRead.body)).toEqual({
      jsonrpc: "2.0",
      id: 3,
      result: {},
    });

    const batch = await POST(
      mcpPost([
        { jsonrpc: "2.0", id: 4, method: "initialize" },
        { jsonrpc: "2.0", id: 5, method: "ping" },
      ]),
    );
    expect(batch.status).toBe(200);
    assertPublicPayload((await readPublicResponse(batch)).dump);

    const noticed = await POST(
      mcpPost({ jsonrpc: "2.0", method: "notifications/initialized" }),
    );
    expect(noticed.status).toBe(202);
    assertPublicPayload((await readPublicResponse(noticed)).dump);

    const cancelled = await POST(
      mcpPost({ jsonrpc: "2.0", method: "notifications/cancelled" }),
    );
    expect(cancelled.status).toBe(202);

    const unknown = await POST(
      mcpPost({ jsonrpc: "2.0", id: 6, method: "resources/list" }),
    );
    expect(unknown.status).toBe(200);
    const unknownBody = (await unknown.json()) as {
      error: { code: number; message: string };
    };
    expect(unknownBody.error.code).toBe(-32601);
    expect(unknownBody.error.message).toBe("Unknown method.");
    expect(JSON.stringify(unknownBody)).not.toContain("resources/list");
    expectSideEffectsUntouched();
  });

  it("rejects anonymous tools/call, including a batch, with today's challenge", async () => {
    const www = WWW_AUTHENTICATE;
    const single = await POST(
      mcpPost({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: "get_budget_summary",
          arguments: { year: 2026, month: 11 },
        },
      }),
    );
    expect(single.status).toBe(401);
    expect(single.headers.get("www-authenticate")).toBe(www);
    expect(await single.json()).toEqual({
      error: "unauthorized",
      error_description: "A valid access token is required.",
    });

    const batched = await POST(
      mcpPost([
        { jsonrpc: "2.0", id: 1, method: "ping" },
        {
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "get_net_worth", arguments: {} },
        },
      ]),
    );
    expect(batched.status).toBe(401);
    expect(batched.headers.get("www-authenticate")).toBe(www);
    expect(await batched.json()).toEqual({
      error: "unauthorized",
      error_description: "A valid access token is required.",
    });

    const malformed = await POST(
      mcpPost({ method: "tools/call", params: { name: "list_accounts" } }),
    );
    expect(malformed.status).toBe(401);
    expect(malformed.headers.get("www-authenticate")).toBe(www);
    expectSideEffectsUntouched();
    expect(consumeAuthRateLimit).not.toHaveBeenCalled();
  });

  it("keeps a bad bearer on tools/list at 401", async () => {
    const response = await POST(
      mcpPost(
        { jsonrpc: "2.0", id: 1, method: "tools/list" },
        "Bearer not-a-valid-token",
      ),
    );
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(WWW_AUTHENTICATE);
    expect(consumeAuthRateLimit).not.toHaveBeenCalled();
    expect(findMcpTokenByRaw).toHaveBeenCalledWith("not-a-valid-token");
    expect(recordMcpAudit).not.toHaveBeenCalled();
    expect(runMcpTool).not.toHaveBeenCalled();
    expect(assertWithinMcpRateLimit).not.toHaveBeenCalled();
  });

  it("still scope-filters tools/list for a valid token", async () => {
    const token: McpIssuedToken = {
      id: "tok-1",
      grantId: "grant-1",
      kind: "access",
      scopes: ["budget.summary.read"],
      audience: mcpResourceUri(),
      codeChallenge: null,
      codeChallengeMethod: null,
      familyId: null,
      expiresAt: new Date(Date.now() + 60_000),
      userId: USER_ID,
      clientId: "cursor",
      includeArt9: false,
    };
    findMcpTokenByRaw.mockResolvedValue(token);
    const response = await POST(
      mcpPost(
        { jsonrpc: "2.0", id: 1, method: "tools/list" },
        "Bearer valid-access-token",
      ),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      result: { tools: Array<{ name: string; title: string }> };
    };
    expect(body.result.tools.map((tool) => tool.name)).toEqual([
      "get_budget_summary",
    ]);
    expect(body.result.tools[0]?.title).toBe("Budget summary");
    expect(JSON.stringify(body)).not.toContain(USER_ID);
    expect(findMcpTokenByRaw).toHaveBeenCalledWith("valid-access-token");
    expect(recordMcpAudit).not.toHaveBeenCalled();
    expect(runMcpTool).not.toHaveBeenCalled();
    expect(consumeAuthRateLimit).not.toHaveBeenCalled();
  });

  it("rejects an oversize anonymous body before parse and before any lookup", async () => {
    let read = false;
    const byHeader = await POST(
      anonymousRequest({
        text: '{"method":"tools/call"}',
        contentLength: String(MCP_ANONYMOUS_MAX_BODY_BYTES + 1),
        onText: () => {
          read = true;
        },
      }),
    );
    expect(byHeader.status).toBe(413);
    expect(read).toBe(false);
    expect(await byHeader.json()).toEqual({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32600, message: "Request body too large." },
    });

    const byBody = await POST(
      anonymousRequest({
        text: "x".repeat(MCP_ANONYMOUS_MAX_BODY_BYTES + 1),
      }),
    );
    expect(byBody.status).toBe(413);
    expect(await byBody.json()).toEqual({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32600, message: "Request body too large." },
    });

    const callText = `${JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
    })}${" ".repeat(MCP_ANONYMOUS_MAX_BODY_BYTES)}`;
    const withCall = await POST(anonymousRequest({ text: callText }));
    expect(withCall.status).toBe(413);
    expect(withCall.headers.get("www-authenticate")).toBeNull();
    expectSideEffectsUntouched();
    expect(consumeAuthRateLimit).not.toHaveBeenCalled();
  });

  it("rejects an anonymous batch longer than 4 and accepts a batch of 4", async () => {
    const five = Array.from({ length: 5 }, (_, index) => ({
      jsonrpc: "2.0",
      id: index + 1,
      method: "tools/list",
    }));
    const tooMany = await POST(mcpPost(five));
    expect(tooMany.status).toBe(400);
    expect(await tooMany.json()).toEqual({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32600, message: "Batch too large." },
    });
    expect(consumeAuthRateLimit).not.toHaveBeenCalled();

    const four = five.slice(0, 4);
    const accepted = await POST(mcpPost(four));
    expect(accepted.status).toBe(200);
    const acceptedBody = (await accepted.json()) as Array<{
      id: number;
      result: { tools: unknown[] };
    }>;
    expect(acceptedBody).toHaveLength(4);
    expect(acceptedBody.map((entry) => entry.id)).toEqual([1, 2, 3, 4]);
    for (const entry of acceptedBody) {
      expect(entry.result.tools).toHaveLength(17);
    }
    expect(consumeAuthRateLimit).toHaveBeenCalledTimes(1);
    expect(consumeAuthRateLimit).toHaveBeenCalledWith(
      "mcp_discovery_ip",
      "unknown",
    );
  });

  it("returns 401 before the batch cap when the batch contains tools/call", async () => {
    const mixed = [
      { jsonrpc: "2.0", id: 1, method: "tools/list" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      { jsonrpc: "2.0", id: 3, method: "tools/list" },
      { jsonrpc: "2.0", id: 4, method: "tools/list" },
      {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "get_budget_summary", arguments: {} },
      },
    ];
    const response = await POST(mcpPost(mixed));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(WWW_AUTHENTICATE);
    expect(await response.json()).toEqual({
      error: "unauthorized",
      error_description: "A valid access token is required.",
    });
    expect(consumeAuthRateLimit).not.toHaveBeenCalled();
    expectSideEffectsUntouched();
  });

  it("returns 429 when the anonymous discovery limit is spent", async () => {
    const { AuthRateLimitError } = await import("@/lib/auth/throttle");
    consumeAuthRateLimit.mockRejectedValueOnce(new AuthRateLimitError(60_000));
    const response = await POST(
      mcpPost({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("60");
    expect(await response.json()).toEqual({
      error: "rate_limited",
      error_description: "Too many requests.",
    });
    expectSideEffectsUntouched();
  });

  it("continues anonymous discovery when the limiter fails open", async () => {
    consumeAuthRateLimit.mockRejectedValueOnce(new Error("db down"));
    const response = await POST(
      mcpPost({ jsonrpc: "2.0", id: 1, method: "ping" }),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      jsonrpc: "2.0",
      id: 1,
      result: {},
    });
    expect(consumeAuthRateLimit).toHaveBeenCalledWith(
      "mcp_discovery_ip",
      "unknown",
    );
    expectSideEffectsUntouched();
  });

  it("lists securitySchemes for all 17 tools and leaves names and schemas", async () => {
    const response = await POST(
      mcpPost({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      result: {
        tools: Array<{
          name: string;
          inputSchema: unknown;
          securitySchemes: Array<{ type: string; scopes: string[] }>;
        }>;
      };
    };
    const names = [
      "get_budget_summary",
      "list_transactions",
      "list_budget_rules",
      "list_contracts",
      "get_cash_wallets",
      "list_holdings",
      "list_holding_lots",
      "list_illiquid_assets",
      "list_savings_goals",
      "simulate_savings_goal",
      "search_transactions",
      "spending_by_category",
      "list_upcoming_debits",
      "get_net_worth",
      "list_accounts",
      "list_household_members",
      "forecast_cashflow",
    ];
    expect(body.result.tools.map((tool) => tool.name)).toEqual(names);
    for (const tool of body.result.tools) {
      expect(tool.securitySchemes).toEqual([
        { type: "oauth2", scopes: [MCP_TOOL_SCOPE[tool.name]] },
      ]);
      const source = MCP_TOOL_DESCRIPTORS.find(
        (entry) => entry.name === tool.name,
      );
      expect(tool.inputSchema).toEqual(source?.inputSchema);
    }
  });

  it("returns a tool error challenge when the token lacks the tool scope", async () => {
    const token: McpIssuedToken = {
      id: "tok-2",
      grantId: "grant-2",
      kind: "access",
      scopes: ["budget.summary.read"],
      audience: mcpResourceUri(),
      codeChallenge: null,
      codeChallengeMethod: null,
      familyId: null,
      expiresAt: new Date(Date.now() + 60_000),
      userId: USER_ID,
      clientId: "cursor",
      includeArt9: false,
    };
    findMcpTokenByRaw.mockResolvedValue(token);
    const denied = await POST(
      mcpPost(
        {
          jsonrpc: "2.0",
          id: 9,
          method: "tools/call",
          params: { name: "list_holdings", arguments: {} },
        },
        "Bearer scoped-token",
      ),
    );
    expect(denied.status).toBe(200);
    const body = (await denied.json()) as {
      result: {
        isError: boolean;
        content: Array<{ type: string; text: string }>;
        _meta: { "mcp/www_authenticate": string[] };
      };
    };
    expect(body.result.isError).toBe(true);
    expect(body.result.content).toEqual([
      {
        type: "text",
        text: "This connection lacks the wealth.holdings.read scope.",
      },
    ]);
    const challenge = body.result._meta["mcp/www_authenticate"][0];
    expect(challenge).toContain("resource_metadata");
    expect(challenge).toBe(`${WWW_AUTHENTICATE}, scope="wealth.holdings.read"`);
    const anon = await POST(
      mcpPost({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "list_holdings", arguments: {} },
      }),
    );
    expect(anon.status).toBe(401);
    expect(anon.headers.get("www-authenticate")).toBe(WWW_AUTHENTICATE);
    expect(challenge).toBe(
      `${anon.headers.get("www-authenticate")}, scope="wealth.holdings.read"`,
    );
    expect(recordMcpAudit).toHaveBeenCalledTimes(1);
    expect(runMcpTool).not.toHaveBeenCalled();
    expect(consumeAuthRateLimit).not.toHaveBeenCalled();
  });

  it("keeps an empty Authorization header and a bare Bearer on the 401 path", async () => {
    for (const method of ["initialize", "tools/list"]) {
      const empty = await POST(mcpPost({ jsonrpc: "2.0", id: 1, method }, ""));
      expect(empty.status).toBe(401);
      expect(empty.headers.get("www-authenticate")).toBe(WWW_AUTHENTICATE);
    }
    const bare = await POST(
      mcpPost({ jsonrpc: "2.0", id: 1, method: "initialize" }, "Bearer "),
    );
    expect(bare.status).toBe(401);
    expect(bare.headers.get("www-authenticate")).toBe(WWW_AUTHENTICATE);
    expect(findMcpTokenByRaw).not.toHaveBeenCalled();
    expect(consumeAuthRateLimit).not.toHaveBeenCalled();
    expectSideEffectsUntouched();
  });

  it("rejects an anonymous tools/call notification before dispatch", async () => {
    const response = await POST(
      mcpPost({
        jsonrpc: "2.0",
        method: "tools/call",
        params: { name: "get_budget_summary" },
      }),
    );
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(WWW_AUTHENTICATE);
    expect(consumeAuthRateLimit).not.toHaveBeenCalled();
    expectSideEffectsUntouched();
  });

  it("answers case and whitespace method variants with -32601 and no tool call", async () => {
    // `Tools/Call` and ` tools/call` miss the tools/call gate and the switch.
    // They are unknown methods: HTTP 200, JSON-RPC -32601, tool not run.
    for (const method of ["Tools/Call", " tools/call"]) {
      const response = await POST(mcpPost({ jsonrpc: "2.0", id: 1, method }));
      expect(response.status).toBe(200);
      const body = (await response.json()) as {
        error: { code: number; message: string };
      };
      expect(body.error).toEqual({ code: -32601, message: "Unknown method." });
    }
    expect(runMcpTool).not.toHaveBeenCalled();
    expect(findMcpTokenByRaw).not.toHaveBeenCalled();
    expect(recordMcpAudit).not.toHaveBeenCalled();
  });

  it("rejects a method that is an array or an object", async () => {
    for (const method of [["tools/list"], { call: "tools/list" }]) {
      const response = await POST(mcpPost({ jsonrpc: "2.0", id: 1, method }));
      expect(response.status).toBe(400);
      const body = (await response.json()) as { error: { code: number } };
      expect(body.error.code).toBe(-32600);
    }
    expect(consumeAuthRateLimit).not.toHaveBeenCalled();
    expect(runMcpTool).not.toHaveBeenCalled();
  });

  it("does not apply anonymous caps when an Authorization header is present", async () => {
    let read = false;
    const headers = new Headers({
      authorization: "Bearer not-a-valid-token",
      "content-length": String(MCP_ANONYMOUS_MAX_BODY_BYTES + 1),
      "content-type": "application/json",
    });
    const request = {
      headers,
      text: async () => {
        read = true;
        return "x".repeat(MCP_ANONYMOUS_MAX_BODY_BYTES + 1);
      },
    } as Request;
    const response = await POST(request);
    expect(response.status).toBe(401);
    expect(read).toBe(false);
    expect(response.headers.get("www-authenticate")).toBe(WWW_AUTHENTICATE);
    expect(consumeAuthRateLimit).not.toHaveBeenCalled();
  });
});
