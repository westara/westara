/**
 * MCP Streamable HTTP — JSON-RPC 2.0 framing.
 *
 * Hand-rolled on purpose: the repo takes no new dependencies, and the
 * published SDK is pinned against zod@3 while the app runs zod@4.
 *
 * Implements the subset of the MCP spec the connector needs:
 *  - `initialize` / `notifications/initialized`
 *  - `tools/list` / `tools/call`
 *  - `ping`
 */

import { z } from "zod";

import {
  MCP_PROTOCOL_VERSION,
  MCP_SERVER_NAME,
  MCP_SERVER_TITLE,
  MCP_SERVER_VERSION,
} from "./mcp-shared";

export const JSONRPC_VERSION = "2.0";

/** JSON-RPC error codes. MCP reuses the JSON-RPC range. */
export const JSONRPC_PARSE_ERROR = -32700;
export const JSONRPC_INVALID_REQUEST = -32600;
export const JSONRPC_METHOD_NOT_FOUND = -32601;
export const JSONRPC_INVALID_PARAMS = -32602;
export const JSONRPC_INTERNAL_ERROR = -32603;
/** MCP: the tool ran but refused (bad scope, no data). */
export const MCP_TOOL_ERROR = -32000;

export const jsonRpcRequestSchema = z.object({
  jsonrpc: z.literal(JSONRPC_VERSION),
  id: z.union([z.string(), z.number()]).nullable().optional(),
  method: z.string().min(1),
  params: z.unknown().optional(),
});

export type JsonRpcRequest = z.infer<typeof jsonRpcRequestSchema>;

export type JsonRpcResponse = {
  jsonrpc: typeof JSONRPC_VERSION;
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
};

export function jsonRpcOk(
  id: string | number | null,
  result: unknown,
): JsonRpcResponse {
  return { jsonrpc: JSONRPC_VERSION, id, result };
}

export function jsonRpcError(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown,
): JsonRpcResponse {
  return {
    jsonrpc: JSONRPC_VERSION,
    id,
    error: data === undefined ? { code, message } : { code, message, data },
  };
}

/**
 * Split a batch body into single requests. A body that is not an array is a
 * single request. Batches are answered with an array of responses.
 */
export function parseJsonRpcBody(raw: unknown): {
  requests: JsonRpcRequest[];
  batch: boolean;
} {
  const candidates = Array.isArray(raw) ? raw : [raw];
  const requests: JsonRpcRequest[] = [];
  for (const candidate of candidates) {
    const parsed = jsonRpcRequestSchema.safeParse(candidate);
    if (parsed.success) requests.push(parsed.data);
  }
  return { requests, batch: Array.isArray(raw) };
}

/** MCP tool annotations. Every Westara tool is a read of our own data. */
export type McpToolAnnotations = {
  title: string;
  readOnlyHint: true;
  destructiveHint: false;
  idempotentHint: true;
  openWorldHint: false;
};

/** OAuth requirement advertised on a tool. Additive; Claude ignores it. */
export type McpToolSecurityScheme = {
  type: "oauth2";
  scopes: string[];
};

/** MCP tool descriptor. */
export type McpToolDescriptor = {
  name: string;
  title: string;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
  annotations: McpToolAnnotations;
  securitySchemes: McpToolSecurityScheme[];
  /** Same schemes, for clients that read tool metadata. */
  _meta: { securitySchemes: McpToolSecurityScheme[] };
};

export type McpCallToolResult = {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
  /**
   * MCP result metadata. Money tools may set `_meta.westaraMoney`
   * (asOf / latestBookingDate / dateTimezone). Unaffected tools omit this.
   */
  _meta?: Record<string, unknown>;
};

export function toolResultText(text: string): McpCallToolResult {
  return { content: [{ type: "text", text }] };
}

export function toolErrorText(text: string): McpCallToolResult {
  return { content: [{ type: "text", text }], isError: true };
}

/**
 * `initialize` result. The client sends its own protocol version; we answer
 * with the version we implement so the client can decide whether to continue.
 */
export function initializeResult(): Record<string, unknown> {
  return {
    protocolVersion: MCP_PROTOCOL_VERSION,
    capabilities: {
      // Read-only connector: no tools that change captain data.
      tools: { listChanged: false },
    },
    serverInfo: {
      name: MCP_SERVER_NAME,
      title: MCP_SERVER_TITLE,
      version: MCP_SERVER_VERSION,
    },
  };
}

/** JSON-RPC `id` for a response. `null` for notifications. */
export function responseId(
  id: string | number | null | undefined,
): string | number | null {
  return id ?? null;
}
