import { describe, expect, it } from "vitest";

import {
  isMcpBlockedImportHash,
  mcpImportHashProvider,
} from "@/lib/captain/mcp/mcp-data-filters";
import {
  JSONRPC_INVALID_PARAMS,
  JSONRPC_INVALID_REQUEST,
  JSONRPC_METHOD_NOT_FOUND,
  jsonRpcError,
  jsonRpcOk,
  parseJsonRpcBody,
} from "@/lib/captain/mcp/mcp-protocol";
import { MCP_SCOPES, MCP_TOOL_SCOPE } from "@/lib/captain/mcp/mcp-shared";
import {
  mcpTokenAllowsTool,
  mcpToolsForScopes,
  runMcpTool,
} from "@/lib/captain/mcp/mcp-tool-registry";

describe("mcp blocked source filter", () => {
  it("blocks BANKSapi rows", () => {
    expect(isMcpBlockedImportHash("bankais:banksapi:sec:acc:1")).toBe(true);
  });

  it("keeps finAPI rows", () => {
    expect(isMcpBlockedImportHash("bankais:finapi:sec:acc:1")).toBe(false);
  });

  it("keeps manual rows", () => {
    expect(isMcpBlockedImportHash(null)).toBe(false);
    expect(isMcpBlockedImportHash(undefined)).toBe(false);
    expect(isMcpBlockedImportHash("manual-hash")).toBe(false);
  });

  it("reads the provider from the hash", () => {
    expect(mcpImportHashProvider("bankais:banksapi:sec:acc:1")).toBe(
      "banksapi",
    );
    expect(mcpImportHashProvider("bankais:finapi:sec:acc:1")).toBe("finapi");
    expect(mcpImportHashProvider("manual")).toBeNull();
    expect(mcpImportHashProvider(null)).toBeNull();
  });

  it("does not match a provider prefix by accident", () => {
    expect(isMcpBlockedImportHash("bankais:banksapi-x:sec:a:1")).toBe(false);
  });
});

describe("mcp json-rpc framing", () => {
  it("parses a single request", () => {
    const { requests, batch } = parseJsonRpcBody({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    });
    expect(batch).toBe(false);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.method).toBe("tools/list");
  });

  it("parses a batch", () => {
    const { requests, batch } = parseJsonRpcBody([
      { jsonrpc: "2.0", id: 1, method: "tools/list" },
      { jsonrpc: "2.0", id: 2, method: "ping" },
    ]);
    expect(batch).toBe(true);
    expect(requests).toHaveLength(2);
  });

  it("rejects a body that is not JSON-RPC", () => {
    expect(parseJsonRpcBody({ method: "tools/list" }).requests).toHaveLength(0);
    expect(parseJsonRpcBody(null).requests).toHaveLength(0);
  });

  it("builds ok and error responses", () => {
    expect(jsonRpcOk(1, { a: 1 })).toEqual({
      jsonrpc: "2.0",
      id: 1,
      result: { a: 1 },
    });
    expect(jsonRpcError(1, JSONRPC_METHOD_NOT_FOUND, "nope").error?.code).toBe(
      JSONRPC_METHOD_NOT_FOUND,
    );
  });
});

describe("mcp tool registry", () => {
  it("lists only the tools the token may call", () => {
    const tools = mcpToolsForScopes(["budget.summary.read"]);
    expect(tools.map((tool) => tool.name)).toEqual(["get_budget_summary"]);
  });

  it("lists every tool with all scopes", () => {
    const tools = mcpToolsForScopes([...MCP_SCOPES]);
    expect(tools).toHaveLength(Object.keys(MCP_TOOL_SCOPE).length);
    expect(MCP_SCOPES).toHaveLength(12);
    expect(tools.map((tool) => tool.name)).toContain("get_cash_wallets");
    expect(tools.map((tool) => tool.name)).toContain("list_holdings");
    expect(tools.map((tool) => tool.name)).toContain("list_holding_lots");
    expect(tools.map((tool) => tool.name)).toContain("list_illiquid_assets");
    expect(tools.map((tool) => tool.name)).toContain("list_savings_goals");
  });

  it("gates a tool on its scope", () => {
    expect(mcpTokenAllowsTool(["budget.rules.read"], "list_budget_rules")).toBe(
      true,
    );
    expect(mcpTokenAllowsTool(["budget.rules.read"], "list_transactions")).toBe(
      false,
    );
    expect(mcpTokenAllowsTool([], "list_contracts")).toBe(false);
    expect(mcpTokenAllowsTool(["cash.wallets.read"], "get_cash_wallets")).toBe(
      true,
    );
    expect(
      mcpTokenAllowsTool(["budget.summary.read"], "get_cash_wallets"),
    ).toBe(false);
    expect(mcpTokenAllowsTool(["wealth.holdings.read"], "list_holdings")).toBe(
      true,
    );
    expect(
      mcpTokenAllowsTool(["wealth.holdings.read"], "list_holding_lots"),
    ).toBe(true);
    expect(mcpTokenAllowsTool(["cash.wallets.read"], "list_holdings")).toBe(
      false,
    );
    expect(mcpTokenAllowsTool(["cash.wallets.read"], "list_holding_lots")).toBe(
      false,
    );
    expect(
      mcpTokenAllowsTool(["wealth.illiquid.read"], "list_illiquid_assets"),
    ).toBe(true);
    expect(
      mcpTokenAllowsTool(["wealth.holdings.read"], "list_illiquid_assets"),
    ).toBe(false);
    expect(
      mcpTokenAllowsTool(["budget.savings_goals.read"], "list_savings_goals"),
    ).toBe(true);
    expect(
      mcpTokenAllowsTool(["budget.summary.read"], "list_savings_goals"),
    ).toBe(false);
  });

  it("refuses a tool whose scope is missing without touching data", async () => {
    const outcome = await runMcpTool(
      "list_transactions",
      {},
      { userId: "u1", personFilter: { kind: "me" }, includeArt9: false },
      ["budget.summary.read"],
    );
    expect(outcome.result.isError).toBe(true);
    expect(outcome.rowCount).toBe(0);
  });

  it("rejects bad arguments before running", async () => {
    const outcome = await runMcpTool(
      "get_budget_summary",
      { year: "not-a-number" },
      { userId: "u1", personFilter: { kind: "me" }, includeArt9: false },
      ["budget.summary.read"],
    );
    expect(outcome.result.isError).toBe(true);
    expect(outcome.rowCount).toBe(0);
  });

  it("rejects an unknown tool", async () => {
    const outcome = await runMcpTool(
      "delete_everything",
      {},
      { userId: "u1", personFilter: { kind: "me" }, includeArt9: false },
      ["budget.summary.read"],
    );
    expect(outcome.result.isError).toBe(true);
  });
});

describe("mcp error codes", () => {
  it("keeps the JSON-RPC code ranges distinct", () => {
    expect(JSONRPC_INVALID_REQUEST).toBe(-32600);
    expect(JSONRPC_INVALID_PARAMS).toBe(-32602);
    expect(JSONRPC_METHOD_NOT_FOUND).toBe(-32601);
  });
});
