import "server-only";

import { desc, eq } from "drizzle-orm";

import {
  type CronRunAuditAction,
  cronActionForPath,
} from "@/lib/cron/cron-run-audit-shared";
import { withOwnerDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

export type RecordCronRunInput = {
  cronPath: string;
  ok?: boolean;
  durationMs: number;
  metadata?: Record<string, unknown>;
};

/** Lightweight global audit_log row for Vercel cron completion — no PII. */
export async function recordCronRun(input: RecordCronRunInput): Promise<void> {
  const action = cronActionForPath(input.cronPath);
  if (!action) {
    logger.warn("cron.run_audit.unknown_path", { cronPath: input.cronPath });
    return;
  }

  const metadata = {
    cronPath: input.cronPath,
    ok: input.ok ?? true,
    durationMs: input.durationMs,
    ...input.metadata,
  };

  logger.info(action, metadata);

  await withOwnerDb(async (db) => {
    await db.insert(auditLog).values({
      userId: null,
      action,
      entityType: "cron",
      metadata,
    });
  });
}

/** Lightweight audit row when a cron failure alert is dispatched (or attempted). */
export async function recordCronAlertSent(input: {
  cronPath: string;
  cronAction: string;
  dispatched: boolean;
  error: string;
  durationMs: number;
}): Promise<void> {
  const metadata = {
    cronPath: input.cronPath,
    cronAction: input.cronAction,
    dispatched: input.dispatched,
    error: input.error,
    durationMs: input.durationMs,
  };

  logger.info("cron.alert_sent", metadata);

  await withOwnerDb(async (db) => {
    await db.insert(auditLog).values({
      userId: null,
      action: "cron.alert_sent",
      entityType: "cron",
      metadata,
    });
  });
}

export async function getLatestCronRun(
  action: CronRunAuditAction,
): Promise<{ createdAt: Date; metadata: unknown } | null> {
  return withOwnerDb(async (db) => {
    const [row] = await db
      .select({
        createdAt: auditLog.createdAt,
        metadata: auditLog.metadata,
      })
      .from(auditLog)
      .where(eq(auditLog.action, action))
      .orderBy(desc(auditLog.createdAt))
      .limit(1);
    return row ?? null;
  });
}

/** Last N cron.* audit rows for a job (platform history). */
export async function getRecentCronRuns(
  action: CronRunAuditAction,
  limit = 8,
): Promise<{ createdAt: Date; metadata: unknown }[]> {
  const capped = Math.min(Math.max(limit, 1), 20);
  return withOwnerDb(async (db) => {
    return db
      .select({
        createdAt: auditLog.createdAt,
        metadata: auditLog.metadata,
      })
      .from(auditLog)
      .where(eq(auditLog.action, action))
      .orderBy(desc(auditLog.createdAt))
      .limit(capped);
  });
}
