import "server-only";

import { and, eq, inArray, isNull, lt, sql } from "drizzle-orm";

import {
  MCP_DISCOVERY_LIMITER_ACTION,
  MCP_DISCOVERY_LIMITER_KEY_PREFIX,
  MCP_DISCOVERY_PURGE_BATCH,
  MCP_DISCOVERY_PURGE_MAX_BATCHES,
  mcpDiscoveryLimiterCutoff,
} from "@/lib/captain/mcp/mcp-discovery-limiter-retention-shared";
import { withOwnerDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";

/** Stop a run that is still finding full batches. The cron maxDuration is 60s. */
export const MCP_DISCOVERY_PURGE_TIME_BUDGET_MS = 30_000;

function purgePredicate(cutoff: Date) {
  return and(
    eq(auditLog.action, MCP_DISCOVERY_LIMITER_ACTION),
    isNull(auditLog.userId),
    sql`starts_with(${auditLog.entityType}, ${MCP_DISCOVERY_LIMITER_KEY_PREFIX})`,
    lt(auditLog.createdAt, cutoff),
  );
}

/**
 * Delete anonymous MCP discovery limiter rows older than 7 days. Counts only.
 * `capped` is true when the batch cap or the time budget stopped the run
 * while rows may remain.
 */
export async function purgeMcpDiscoveryLimiterRows(
  now = new Date(),
  clock: () => number = Date.now,
): Promise<{ deleted: number; capped: boolean }> {
  const whereDue = purgePredicate(mcpDiscoveryLimiterCutoff(now));
  const started = clock();
  let deleted = 0;
  let capped = false;
  for (let batch = 0; batch < MCP_DISCOVERY_PURGE_MAX_BATCHES; batch++) {
    if (clock() - started >= MCP_DISCOVERY_PURGE_TIME_BUDGET_MS) {
      capped = true;
      break;
    }
    const removed = await withOwnerDb(async (db) => {
      const due = await db
        .select({ id: auditLog.id })
        .from(auditLog)
        .where(whereDue)
        .limit(MCP_DISCOVERY_PURGE_BATCH);
      if (due.length === 0) return 0;
      const rows = await db
        .delete(auditLog)
        .where(
          and(
            inArray(
              auditLog.id,
              due.map((row) => row.id),
            ),
            whereDue,
          ),
        )
        .returning({ id: auditLog.id });
      return rows.length;
    });
    deleted += removed;
    if (removed < MCP_DISCOVERY_PURGE_BATCH) break;
    if (batch === MCP_DISCOVERY_PURGE_MAX_BATCHES - 1) capped = true;
  }
  return { deleted, capped };
}
