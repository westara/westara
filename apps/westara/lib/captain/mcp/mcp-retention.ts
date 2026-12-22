import "server-only";

import { lt } from "drizzle-orm";

import { purgeMcpDiscoveryLimiterRows } from "@/lib/captain/mcp/mcp-discovery-limiter-retention";
import { sanitizeCronError } from "@/lib/cron/cron-run-audit-shared";
import { withServiceDb } from "@/lib/db";
import { mcpAuditLog, mcpOauthTokens } from "@/lib/db/mcp-schema";
import { logger } from "@/lib/logger";
import { reportException } from "@/lib/observability/report-exception";

/**
 * MCP connector retention.
 *
 * Audit rows live 12 months. Tokens are dropped once they are expired or
 * revoked. Anonymous discovery limiter rows in audit_log are deleted after
 * 7 days; a failure there is reported and does not drop the other counts.
 * Nothing here touches a grant — the captain's connection lives
 * until they revoke it or the account is deleted.
 */

/** How long a call-audit row is kept. */
export const MCP_AUDIT_RETENTION_MONTHS = 12;

export type McpRetentionPurgeResult = {
  auditDeleted: number;
  tokensDeleted: number;
  limiterDeleted: number;
  /** True when the limiter purge stopped early and rows may remain. */
  limiterCapped: boolean;
  /** Set when the discovery-limiter purge failed after the other deletes. */
  limiterError?: string;
};

/** Delete audit rows, dead tokens, and old discovery-limiter rows. Counts only. */
export async function purgeMcpRetention(): Promise<McpRetentionPurgeResult> {
  const cutoff = new Date();
  cutoff.setMonth(cutoff.getMonth() - MCP_AUDIT_RETENTION_MONTHS);

  const deleted = await withServiceDb(async (db) => {
    // The two deletes touch different tables.
    const [auditRows, tokenRows] = await Promise.all([
      db
        .delete(mcpAuditLog)
        .where(lt(mcpAuditLog.createdAt, cutoff))
        .returning({ id: mcpAuditLog.id }),
      db
        .delete(mcpOauthTokens)
        .where(lt(mcpOauthTokens.expiresAt, new Date()))
        .returning({ id: mcpOauthTokens.id }),
    ]);

    return {
      auditDeleted: auditRows.length,
      tokensDeleted: tokenRows.length,
    };
  });

  try {
    const limiter = await purgeMcpDiscoveryLimiterRows();
    return {
      ...deleted,
      limiterDeleted: limiter.deleted,
      limiterCapped: limiter.capped,
    };
  } catch (error) {
    const limiterError = sanitizeCronError(error);
    logger.error("mcp.discovery_limiter_purge_failed", { error: limiterError });
    reportException(error, {
      tags: { event: "mcp.discovery_limiter_purge_failed" },
    });
    return {
      ...deleted,
      limiterDeleted: 0,
      limiterCapped: false,
      limiterError,
    };
  }
}
