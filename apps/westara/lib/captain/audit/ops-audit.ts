import "server-only";

import { and, desc, eq, isNull } from "drizzle-orm";
import { withOwnerDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";
import { redactOpsAuditMetadata } from "@/lib/observability/pii-redact-shared";

export type OpsAuditAction =
  | "logbook.create"
  | "logbook.update"
  | "logbook.delete"
  | "logbook.restore"
  | "holdings.rebuild"
  | "holdings.reconcile"
  | "holdings.heal"
  | "health.alert";

export async function recordOpsEvent(input: {
  action: OpsAuditAction;
  userId?: string | null;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const { action, userId = null, entityType, entityId, metadata } = input;
  const safeMeta = redactOpsAuditMetadata(metadata);

  logger.info(action, {
    userId: userId ?? undefined,
    entityType,
    entityId,
    ...safeMeta,
  });

  await withOwnerDb(async (db) => {
    await db.insert(auditLog).values({
      userId: userId ?? null,
      action,
      entityType: entityType ?? null,
      entityId: entityId ?? null,
      metadata: safeMeta,
    });
  });
}

export async function getLatestOpsEvent(
  action: OpsAuditAction,
  userId?: string | null,
): Promise<{ createdAt: Date; metadata: unknown } | null> {
  return withOwnerDb(async (db) => {
    const [row] = await db
      .select({
        createdAt: auditLog.createdAt,
        metadata: auditLog.metadata,
      })
      .from(auditLog)
      .where(
        userId
          ? and(eq(auditLog.action, action), eq(auditLog.userId, userId))
          : and(eq(auditLog.action, action), isNull(auditLog.userId)),
      )
      .orderBy(desc(auditLog.createdAt))
      .limit(1);
    return row ?? null;
  });
}

export async function getGlobalReconcileSummary(): Promise<{
  lastRunAt: string | null;
  usersScanned: number;
  mismatchesFound: number;
  healed: number;
} | null> {
  const latest = await getLatestOpsEvent("holdings.reconcile", null);
  if (!latest?.metadata || typeof latest.metadata !== "object") return null;
  const meta = latest.metadata as Record<string, unknown>;
  return {
    lastRunAt: latest.createdAt.toISOString(),
    usersScanned: Number(meta.usersScanned ?? 0),
    mismatchesFound: Number(meta.mismatchesFound ?? 0),
    healed: Number(meta.healed ?? 0),
  };
}

export async function getUserLastRebuildAt(
  userId: string,
): Promise<string | null> {
  const latest = await getLatestOpsEvent("holdings.rebuild", userId);
  return latest?.createdAt.toISOString() ?? null;
}

export async function getLatestGlobalOpsEvent(action: OpsAuditAction): Promise<{
  createdAt: Date;
  metadata: unknown;
  userId: string | null;
} | null> {
  return withOwnerDb(async (db) => {
    const [row] = await db
      .select({
        createdAt: auditLog.createdAt,
        metadata: auditLog.metadata,
        userId: auditLog.userId,
      })
      .from(auditLog)
      .where(eq(auditLog.action, action))
      .orderBy(desc(auditLog.createdAt))
      .limit(1);
    return row ?? null;
  });
}
