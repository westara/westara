import "server-only";

import { and, desc, eq, ne } from "drizzle-orm";
import { MCP_RATE_COUNTER_TOOL } from "@/lib/captain/mcp/mcp-shared";
import { withServiceDb, withUserDb } from "@/lib/db";
import { mcpAuditLog } from "@/lib/db/mcp-schema";

/**
 * Per-call audit trail.
 *
 * Records who called which tool, when, under which scopes, and how many rows
 * came back. Never the payload, never the IP (Legal L-60/g).
 */

export type McpAuditEntry = {
  userId: string;
  clientId: string;
  tool: string;
  scopes: string;
  result: "ok" | "error";
  rowCount: number;
};

/** Write one audit row. Never throws into the tool path. */
export async function recordMcpAudit(entry: McpAuditEntry): Promise<void> {
  try {
    await withServiceDb(async (db) => {
      await db.insert(mcpAuditLog).values({
        userId: entry.userId,
        clientId: entry.clientId,
        tool: entry.tool,
        scopes: entry.scopes,
        result: entry.result,
        rowCount: entry.rowCount,
      });
    });
  } catch {
    // An audit write must never break a captain's read.
  }
}

/** Audit rows for a captain, newest first. Rate counters are not shown. */
export async function listMcpAuditForUser(
  userId: string,
  limit = 50,
): Promise<
  Array<{
    id: number;
    clientId: string;
    tool: string;
    scopes: string;
    result: string;
    rowCount: number;
    createdAt: Date;
  }>
> {
  return withUserDb(userId, async (db) => {
    const rows = await db
      .select({
        id: mcpAuditLog.id,
        clientId: mcpAuditLog.clientId,
        tool: mcpAuditLog.tool,
        scopes: mcpAuditLog.scopes,
        result: mcpAuditLog.result,
        rowCount: mcpAuditLog.rowCount,
        createdAt: mcpAuditLog.createdAt,
      })
      .from(mcpAuditLog)
      .where(
        and(
          eq(mcpAuditLog.userId, userId),
          ne(mcpAuditLog.tool, MCP_RATE_COUNTER_TOOL),
        ),
      )
      .orderBy(desc(mcpAuditLog.createdAt))
      .limit(Math.min(200, Math.max(1, limit)));
    return rows;
  });
}
