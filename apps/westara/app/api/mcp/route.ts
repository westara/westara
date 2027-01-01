import { NextResponse } from "next/server";

import { resolveRequestId } from "@/lib/api/request-id-shared";
import { AuthRateLimitError, consumeAuthRateLimit } from "@/lib/auth/throttle";
import { recordMcpAudit } from "@/lib/captain/mcp/mcp-audit";
import { isMcpConnectorEnabled } from "@/lib/captain/mcp/mcp-flags";
import {
  findMcpTokenByRaw,
  type McpIssuedToken,
  touchMcpGrant,
} from "@/lib/captain/mcp/mcp-oauth-store";
import {
  initializeResult,
  JSONRPC_INVALID_PARAMS,
  JSONRPC_INVALID_REQUEST,
  JSONRPC_METHOD_NOT_FOUND,
  JSONRPC_PARSE_ERROR,
  type JsonRpcResponse,
  jsonRpcError,
  jsonRpcOk,
  type McpCallToolResult,
  parseJsonRpcBody,
} from "@/lib/captain/mcp/mcp-protocol";
import {
  assertWithinMcpRateLimit,
  McpRateLimitError,
} from "@/lib/captain/mcp/mcp-rate-limit";
import {
  buildWwwAuthenticate,
  MCP_ACCESS_TOKEN_TTL_MS,
  MCP_ANONYMOUS_MAX_BATCH,
  MCP_ANONYMOUS_MAX_BODY_BYTES,
  mcpResourceUri,
  mcpScopeForTool,
} from "@/lib/captain/mcp/mcp-shared";
import {
  buildMcpStaticBearerPrincipal,
  MCP_STATIC_BEARER_GRANT_ID,
  mcpStaticBearerEnvFromProcess,
  mcpStaticBearerMatches,
  resolveMcpStaticBearer,
} from "@/lib/captain/mcp/mcp-static-bearer-shared";
import {
  MCP_TOOL_DESCRIPTORS,
  mcpToolsForScopes,
  runMcpTool,
} from "@/lib/captain/mcp/mcp-tool-registry";
import { getUserLocale } from "@/lib/captain/profile/user-settings";
import { logger } from "@/lib/logger";
import { getClientIp } from "@/lib/request-ip";

export const dynamic = "force-dynamic";

/**
 * MCP endpoint — Streamable HTTP transport.
 *
 * Stateless: every request is handled on its own, so any instance can serve
 * any call. No session id, no sticky routing.
 */

type AuthOutcome =
  | { ok: true; token: McpIssuedToken }
  | { ok: false; response: NextResponse };

/**
 * Static bearer is a smoke-test fallback. It is off unless
 * MCP_CONNECTOR_STATIC_BEARER_ENABLED=true. Issue and revoke are documented
 * on `mcp-static-bearer-shared.ts`. The principal still passes the scope,
 * rate-limit, and audit checks below. Art. 9 stays masked.
 */
let staticBearerMisconfigWarned = false;

function matchStaticBearer(raw: string): McpIssuedToken | null {
  const resolved = resolveMcpStaticBearer(
    mcpStaticBearerEnvFromProcess(process.env),
  );
  if (resolved.misconfigured && !staticBearerMisconfigWarned) {
    staticBearerMisconfigWarned = true;
    logger.warn("mcp.static_bearer_misconfigured", {
      detail:
        "MCP_CONNECTOR_STATIC_BEARER_ENABLED is set but the token, user id, or scopes are missing. The static bearer is ignored.",
    });
  }
  if (!resolved.config || !mcpStaticBearerMatches(raw, resolved.config.token)) {
    return null;
  }
  const principal = buildMcpStaticBearerPrincipal(
    resolved.config,
    mcpResourceUri(),
  );
  return {
    ...principal,
    codeChallenge: null,
    codeChallengeMethod: null,
    familyId: null,
    expiresAt: new Date(Date.now() + MCP_ACCESS_TOKEN_TTL_MS),
  };
}

/** Pull the bearer token out of the Authorization header. */
function readBearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  const value = match?.[1]?.trim();
  return value ? value : null;
}

/** 401 with the RFC 9728 discovery pointer and the scope we need. */
function unauthorizedResponse(scope?: string): NextResponse {
  return new NextResponse(
    JSON.stringify({
      error: "unauthorized",
      error_description: "A valid access token is required.",
    }),
    {
      status: 401,
      headers: {
        "content-type": "application/json",
        "www-authenticate": buildWwwAuthenticate(scope),
      },
    },
  );
}

/**
 * Tool-level auth failure for a caller that already passed HTTP auth.
 * ChatGPT reads `_meta["mcp/www_authenticate"]`. The challenge string matches
 * the HTTP 401 header from {@link unauthorizedResponse}.
 */
function toolAuthErrorResult(
  message: string,
  scope?: string,
): McpCallToolResult {
  return {
    isError: true,
    content: [{ type: "text", text: message }],
    _meta: { "mcp/www_authenticate": [buildWwwAuthenticate(scope)] },
  };
}

/** 404 while the connector is switched off. */
function notFoundResponse(requestId: string): NextResponse {
  return NextResponse.json(
    { error: "not_found", error_description: "Not found.", requestId },
    { status: 404 },
  );
}

/**
 * Authorization codes are stored as kind "access" with PKCE columns set.
 * Token exchange still loads those rows. This endpoint must not treat
 * them as bearers. Real access tokens and the static bearer leave both
 * columns null. An empty string is not null, so it is rejected too.
 */
function mcpTokenHasPkceMaterial(token: McpIssuedToken): boolean {
  return token.codeChallenge != null || token.codeChallengeMethod != null;
}

async function authenticate(request: Request): Promise<AuthOutcome> {
  const raw = readBearerToken(request);
  if (!raw) return { ok: false, response: unauthorizedResponse() };
  const token = matchStaticBearer(raw) ?? (await findMcpTokenByRaw(raw));
  if (token?.kind !== "access") {
    return { ok: false, response: unauthorizedResponse() };
  }
  if (mcpTokenHasPkceMaterial(token)) {
    return { ok: false, response: unauthorizedResponse() };
  }
  // OAuth tokens and the static bearer are both audience-bound to /api/mcp.
  if (token.audience !== mcpResourceUri()) {
    return { ok: false, response: unauthorizedResponse() };
  }
  return { ok: true, token };
}

/** True when any JSON-RPC item in the body is tools/call, valid or not. */
function bodyContainsToolsCall(raw: unknown): boolean {
  const items = Array.isArray(raw) ? raw : [raw];
  return items.some((item) => {
    if (!item || typeof item !== "object") return false;
    return (item as { method?: unknown }).method === "tools/call";
  });
}

/** Content-Length when it is a non-negative integer. Otherwise null. */
function numericContentLength(request: Request): number | null {
  const raw = request.headers.get("content-length");
  if (raw == null) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const length = Number(trimmed);
  return Number.isSafeInteger(length) ? length : null;
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

function bodyTooLargeResponse(): NextResponse {
  return NextResponse.json(
    jsonRpcError(null, JSONRPC_INVALID_REQUEST, "Request body too large."),
    { status: 413 },
  );
}

function batchTooLargeResponse(): NextResponse {
  return NextResponse.json(
    jsonRpcError(null, JSONRPC_INVALID_REQUEST, "Batch too large."),
    { status: 400 },
  );
}

function parseJsonText(text: string): unknown {
  if (!text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** 429 for the anonymous discovery window. Nothing is dispatched. */
function discoveryRateLimited(error: AuthRateLimitError): NextResponse {
  const retryAfter = String(Math.ceil(error.retryAfterMs / 1000));
  return NextResponse.json(
    { error: "rate_limited", error_description: "Too many requests." },
    { status: 429, headers: { "retry-after": retryAfter } },
  );
}

export async function POST(request: Request): Promise<Response> {
  const requestId = resolveRequestId(request);
  if (!(await isMcpConnectorEnabled())) {
    return notFoundResponse(requestId);
  }

  // No Authorization header: discovery only. A present header, even a bad
  // one, stays on the authenticated path (no anonymous downgrade).
  const anonymous = !request.headers.has("authorization");
  let token: McpIssuedToken | null = null;
  if (!anonymous) {
    const auth = await authenticate(request);
    if (!auth.ok) return auth.response;
    token = auth.token;
  }

  // Anonymous caps run before parse. A present Authorization header skips
  // them, including a header that later fails authentication.
  if (anonymous) {
    const contentLength = numericContentLength(request);
    if (contentLength != null && contentLength > MCP_ANONYMOUS_MAX_BODY_BYTES) {
      return bodyTooLargeResponse();
    }
  }

  let text: string;
  try {
    text = await request.text();
  } catch {
    return NextResponse.json(
      jsonRpcError(
        null,
        JSONRPC_PARSE_ERROR,
        "Could not read the request body.",
      ),
      { status: 400 },
    );
  }
  if (anonymous && utf8ByteLength(text) > MCP_ANONYMOUS_MAX_BODY_BYTES) {
    return bodyTooLargeResponse();
  }

  const body = parseJsonText(text);
  if (body === undefined) {
    return NextResponse.json(
      jsonRpcError(
        null,
        JSONRPC_PARSE_ERROR,
        "The request body is not valid JSON.",
      ),
      { status: 400 },
    );
  }

  // Any tools/call in an anonymous body fails the whole request, before
  // the batch cap, dispatch, audit, rate limit, or a database read.
  // An oversize body is rejected above, even when the text says tools/call.
  if (anonymous && bodyContainsToolsCall(body)) {
    return unauthorizedResponse();
  }

  if (
    anonymous &&
    Array.isArray(body) &&
    body.length > MCP_ANONYMOUS_MAX_BATCH
  ) {
    return batchTooLargeResponse();
  }

  const { requests, batch } = parseJsonRpcBody(body);
  if (requests.length === 0) {
    return NextResponse.json(
      jsonRpcError(
        null,
        JSONRPC_INVALID_REQUEST,
        "Not a valid JSON-RPC request.",
      ),
      { status: 400 },
    );
  }

  // Per-IP limit for anonymous requests that reached dispatch. A limiter
  // failure stays open: discovery is static and does no captain read.
  if (anonymous) {
    try {
      await consumeAuthRateLimit(
        "mcp_discovery_ip",
        getClientIp(request.headers) ?? "unknown",
      );
    } catch (error) {
      if (error instanceof AuthRateLimitError) {
        return discoveryRateLimited(error);
      }
    }
  }

  // A batch runs its calls in parallel — they are independent.
  const settled = await Promise.all(
    requests.map((rpc) => handleRpc(rpc, token)),
  );
  const responses: JsonRpcResponse[] = settled.filter(
    (response): response is JsonRpcResponse => response !== null,
  );

  // A batch of only notifications answers 202 with no body.
  if (responses.length === 0) {
    return new NextResponse(null, { status: 202 });
  }

  const payload = batch ? responses : responses[0];
  return NextResponse.json(payload, {
    status: 200,
    headers: {
      "content-type": "application/json",
      // No session: the server is stateless.
      "mcp-protocol-version": "2025-06-18",
    },
  });
}

/** Handle one JSON-RPC call. Returns null for notifications. */
async function handleRpc(
  rpc: { id?: string | number | null; method: string; params?: unknown },
  token: McpIssuedToken | null,
): Promise<JsonRpcResponse | null> {
  const id = rpc.id ?? null;
  const isNotification = rpc.id === undefined || rpc.id === null;

  try {
    switch (rpc.method) {
      case "initialize":
        return isNotification ? null : jsonRpcOk(id, initializeResult());

      case "notifications/initialized":
      case "notifications/cancelled":
        return null;

      case "ping":
        return isNotification ? null : jsonRpcOk(id, {});

      case "tools/list":
        return isNotification
          ? null
          : jsonRpcOk(id, {
              tools: token
                ? mcpToolsForScopes(token.scopes)
                : MCP_TOOL_DESCRIPTORS,
            });

      case "tools/call": {
        // Anonymous tools/call is rejected in POST before handleRpc.
        if (!token) {
          return isNotification
            ? null
            : jsonRpcOk(
                id,
                toolAuthErrorResult("A valid access token is required."),
              );
        }
        const params = (rpc.params ?? {}) as {
          name?: unknown;
          arguments?: unknown;
        };
        if (typeof params.name !== "string" || !params.name) {
          return isNotification
            ? null
            : jsonRpcError(
                id,
                JSONRPC_INVALID_PARAMS,
                "tools/call needs a tool name.",
              );
        }

        const requiredScope = mcpScopeForTool(params.name);
        if (requiredScope && !token.scopes.includes(requiredScope)) {
          await recordMcpAudit({
            userId: token.userId,
            clientId: token.clientId,
            tool: params.name,
            scopes: token.scopes.join(" "),
            result: "error",
            rowCount: 0,
          });
          return isNotification
            ? null
            : jsonRpcOk(
                id,
                toolAuthErrorResult(
                  `This connection lacks the ${requiredScope} scope.`,
                  requiredScope,
                ),
              );
        }

        try {
          await assertWithinMcpRateLimit({
            tokenId: token.id,
            userId: token.userId,
          });
        } catch (error) {
          if (error instanceof McpRateLimitError) {
            await recordMcpAudit({
              userId: token.userId,
              clientId: token.clientId,
              tool: params.name,
              scopes: token.scopes.join(" "),
              result: "error",
              rowCount: 0,
            });
            return isNotification
              ? null
              : jsonRpcError(
                  id,
                  JSONRPC_INVALID_REQUEST,
                  "Rate limit reached. Try again later.",
                  { retryAfterSeconds: error.retryAfterSeconds },
                );
          }
          throw error;
        }

        const locale = await getUserLocale(token.userId);
        const outcome = await runMcpTool(
          params.name,
          params.arguments,
          {
            userId: token.userId,
            personFilter: { kind: "me" },
            includeArt9: token.includeArt9,
            locale,
          },
          token.scopes,
        );

        await recordMcpAudit({
          userId: token.userId,
          clientId: token.clientId,
          tool: params.name,
          scopes: token.scopes.join(" "),
          result: outcome.result.isError ? "error" : "ok",
          rowCount: outcome.rowCount,
        });
        // The static bearer has no consent row. Skip the touch so the smoke
        // call does not write a grant id that was never issued.
        if (token.grantId !== MCP_STATIC_BEARER_GRANT_ID) {
          await touchMcpGrant(token.grantId);
        }

        return isNotification ? null : jsonRpcOk(id, outcome.result);
      }

      default:
        return isNotification
          ? null
          : jsonRpcError(id, JSONRPC_METHOD_NOT_FOUND, "Unknown method.");
    }
  } catch {
    return isNotification
      ? null
      : jsonRpcError(
          id,
          JSONRPC_INVALID_REQUEST,
          "The request could not be processed.",
        );
  }
}

/**
 * GET is not used by the stateless transport. Some clients probe it, so we
 * answer with the same 401 the spec expects when no token is presented.
 */
export async function GET(request: Request): Promise<Response> {
  const requestId = resolveRequestId(request);
  if (!(await isMcpConnectorEnabled())) {
    return notFoundResponse(requestId);
  }
  const auth = await authenticate(request);
  if (!auth.ok) return auth.response;
  return new NextResponse(null, {
    status: 405,
    headers: { allow: "POST" },
  });
}

export async function DELETE(): Promise<Response> {
  return new NextResponse(null, { status: 405, headers: { allow: "POST" } });
}
