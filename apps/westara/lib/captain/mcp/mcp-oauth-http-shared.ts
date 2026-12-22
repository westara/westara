/**
 * OAuth error mapping for MCP authorize and token database failures.
 *
 * Pure: no database client. Routes turn the result into JSON. A missing
 * table or a bad value stays `server_error`. A dead connection, a lock
 * abort, or a statement timeout is `temporarily_unavailable`.
 */

import {
  isRetriableDbConnectionError,
  isStatementTimeoutError,
  walkErrorChain,
} from "@/lib/db/pool-config-shared";

export const MCP_OAUTH_SERVER_ERROR_DESCRIPTION =
  "The authorization server encountered an unexpected condition.";

export const MCP_OAUTH_UNAVAILABLE_DESCRIPTION =
  "The authorization server is temporarily unavailable.";

/** Serialization failure and deadlock. The transaction is already aborted. */
const MCP_OAUTH_LOCK_CODES = new Set(["40001", "40P01"]);

export type McpOauthDbFailure = {
  error: "server_error" | "temporarily_unavailable";
  description: string;
  status: 500 | 503;
  sqlstate: string | null;
};

function nodeCode(node: unknown): string {
  if (!node || typeof node !== "object" || !("code" in node)) return "";
  return String((node as { code?: unknown }).code ?? "");
}

/** First SQLSTATE or driver code on the error, including Drizzle's `cause`. */
export function mcpOauthSqlState(err: unknown): string | null {
  for (const node of walkErrorChain(err)) {
    const code = nodeCode(node);
    if (/^[0-9A-Z]{5}$/.test(code) || /^E[A-Z0-9]+$/.test(code)) return code;
  }
  return null;
}

function hasLockAbort(err: unknown): boolean {
  for (const node of walkErrorChain(err)) {
    if (MCP_OAUTH_LOCK_CODES.has(nodeCode(node))) return true;
  }
  return false;
}

/**
 * True when the authorize client list may be read again once.
 *
 * Connection loss is not included. `withServiceDb` already retries that
 * once. A token insert must not use this helper: an ambiguous commit is
 * not safe to replay inside the same request.
 */
export function isMcpOauthClientReadRetryable(err: unknown): boolean {
  return isStatementTimeoutError(err) || hasLockAbort(err);
}

/** Map a thrown database error to an OAuth token/authorize JSON error. */
export function mcpOauthDbFailure(err: unknown): McpOauthDbFailure {
  const sqlstate = mcpOauthSqlState(err);
  if (
    isRetriableDbConnectionError(err) ||
    isStatementTimeoutError(err) ||
    hasLockAbort(err)
  ) {
    return {
      error: "temporarily_unavailable",
      description: MCP_OAUTH_UNAVAILABLE_DESCRIPTION,
      status: 503,
      sqlstate,
    };
  }
  return {
    error: "server_error",
    description: MCP_OAUTH_SERVER_ERROR_DESCRIPTION,
    status: 500,
    sqlstate,
  };
}
