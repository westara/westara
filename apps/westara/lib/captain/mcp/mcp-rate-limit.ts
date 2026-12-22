import "server-only";

import { createHash } from "node:crypto";

import { and, count, eq, gte, sql } from "drizzle-orm";
import {
  MCP_RATE_COUNTER_TOOL,
  MCP_RATE_LIMITS,
} from "@/lib/captain/mcp/mcp-shared";
import { withOwnerDb } from "@/lib/db";
import { mcpAuditLog } from "@/lib/db/mcp-schema";

/**
 * MCP rate limits.
 *
 * Three windows, checked together: per access token, per captain, and one
 * global cap that protects the app instance. A call that trips any of them
 * gets 429 with a Retry-After.
 *
 * Counters live in `mcp_audit_log` rows with a `rate` tool name, so there is
 * no extra table and the counters roll off with the audit retention job.
 */

export class McpRateLimitError extends Error {
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super("RATE_LIMITED");
    this.name = "McpRateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const RATE_TOOL_NAME = MCP_RATE_COUNTER_TOOL;

function isRateLimitSkipped(): boolean {
  return (
    process.env.E2E_SKIP_RATE_LIMITS === "true" ||
    process.env.NODE_ENV === "development"
  );
}

/** Hash a key so the counter rows carry no raw token or user id. */
function rateKey(scope: string, identifier: string): string {
  const hash = createHash("sha256")
    .update(`${scope}:${identifier.trim().toLowerCase()}`)
    .digest("hex");
  return `${scope}:${hash}`;
}

/** Rows recorded for a key inside the window. */
async function countInWindow(entityType: string, since: Date): Promise<number> {
  return withOwnerDb(async (db) => {
    const [row] = await db
      .select({ attempts: count() })
      .from(mcpAuditLog)
      .where(
        and(
          eq(mcpAuditLog.tool, RATE_TOOL_NAME),
          eq(mcpAuditLog.clientId, entityType),
          gte(mcpAuditLog.createdAt, since),
        ),
      );
    return row?.attempts ?? 0;
  });
}

/**
 * Check and record one call against the token, user and global windows.
 *
 * Throws {@link McpRateLimitError} when any window is exhausted. Nothing is
 * recorded in that case, so a rejected call does not extend the block.
 */
export async function assertWithinMcpRateLimit(input: {
  tokenId: string;
  userId: string;
}): Promise<void> {
  if (isRateLimitSkipped()) return;

  const checks = [
    { scope: "token", id: input.tokenId, limit: MCP_RATE_LIMITS.perToken },
    { scope: "user", id: input.userId, limit: MCP_RATE_LIMITS.perUser },
    { scope: "global", id: "all", limit: MCP_RATE_LIMITS.global },
  ];

  // The three windows are independent reads.
  const used = await Promise.all(
    checks.map((check) =>
      countInWindow(
        rateKey(check.scope, check.id),
        new Date(Date.now() - check.limit.windowMs),
      ),
    ),
  );

  for (const [index, check] of checks.entries()) {
    if ((used[index] ?? 0) >= check.limit.max) {
      throw new McpRateLimitError(Math.ceil(check.limit.windowMs / 1000));
    }
  }

  // Record one row per window so the next check sees it.
  await withOwnerDb(async (db) => {
    const rows = checks.map((check) => ({
      userId: input.userId,
      clientId: rateKey(check.scope, check.id),
      tool: RATE_TOOL_NAME,
      scopes: "",
      result: "ok",
      rowCount: 0,
    }));
    await db.insert(mcpAuditLog).values(rows);
  });
}

/** Counter rows for the rate limiter are not captain-visible audit rows. */
export function isMcpRateCounterRow(tool: string): boolean {
  return tool === RATE_TOOL_NAME;
}

/** Count of live counter rows for a window — used by the cleanup job. */
export async function countMcpRateCounterRows(): Promise<number> {
  return withOwnerDb(async (db) => {
    const [row] = await db
      .select({ attempts: sql<number>`count(*)::int` })
      .from(mcpAuditLog)
      .where(eq(mcpAuditLog.tool, RATE_TOOL_NAME));
    return row?.attempts ?? 0;
  });
}
