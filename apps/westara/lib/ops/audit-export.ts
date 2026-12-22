import "server-only";

import { and, desc, eq, gte, ilike, inArray, lte, or, sql } from "drizzle-orm";

import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { auditLog } from "@/lib/db/schema";
import type { AuditExportRow } from "@/lib/ops/audit-export-shared";

const DEFAULT_EXPORT_LIMIT = 5_000;
const MAX_EXPORT_LIMIT = 20_000;

export type AuditExportSearchInput = {
  actionPrefix?: "ops" | "cron" | "all";
  action?: string;
  actorUserId?: string;
  actorEmail?: string;
  entityId?: string;
  from?: Date;
  to?: Date;
  limit?: number;
};

function actionPrefixCondition(prefix: AuditExportSearchInput["actionPrefix"]) {
  if (prefix === "ops") {
    return sql`${auditLog.action} like 'ops.%'`;
  }
  if (prefix === "cron") {
    return sql`${auditLog.action} like 'cron.%'`;
  }
  return or(
    sql`${auditLog.action} like 'ops.%'`,
    sql`${auditLog.action} like 'cron.%'`,
    sql`${auditLog.action} like 'data.%'`,
  );
}

/** Compliance export — ops / cron / staff dogfood `data.*`; no monetary fields. */
export async function fetchAuditExportRows(
  input: AuditExportSearchInput,
): Promise<AuditExportRow[]> {
  const limit = Math.min(
    MAX_EXPORT_LIMIT,
    Math.max(1, input.limit ?? DEFAULT_EXPORT_LIMIT),
  );

  return withServiceDb(async (db) => {
    const conditions = [actionPrefixCondition(input.actionPrefix ?? "all")];

    if (input.action?.trim()) {
      conditions.push(eq(auditLog.action, input.action.trim()));
    }

    if (input.actorUserId?.trim()) {
      conditions.push(eq(auditLog.userId, input.actorUserId.trim()));
    }

    if (input.entityId?.trim()) {
      conditions.push(eq(auditLog.entityId, input.entityId.trim()));
    }

    if (input.from) {
      conditions.push(gte(auditLog.createdAt, input.from));
    }

    if (input.to) {
      conditions.push(lte(auditLog.createdAt, input.to));
    }

    if (input.actorEmail?.trim()) {
      const pattern = `%${input.actorEmail.trim().replace(/%/g, "\\%")}%`;
      const actorRows = await db
        .select({ id: users.id })
        .from(users)
        .where(ilike(users.email, pattern))
        .limit(50);
      const actorFilterUserIds = actorRows.map((row) => row.id);
      if (actorFilterUserIds.length === 0) return [];
      conditions.push(inArray(auditLog.userId, actorFilterUserIds));
    }

    const rows = await db
      .select({
        id: auditLog.id,
        createdAt: auditLog.createdAt,
        userId: auditLog.userId,
        action: auditLog.action,
        entityType: auditLog.entityType,
        entityId: auditLog.entityId,
        metadata: auditLog.metadata,
        actorEmail: users.email,
      })
      .from(auditLog)
      .leftJoin(users, eq(users.id, auditLog.userId))
      .where(and(...conditions))
      .orderBy(desc(auditLog.createdAt))
      .limit(limit);

    return rows.map((row) => ({
      id: row.id,
      createdAt: row.createdAt.toISOString(),
      action: row.action,
      actorUserId: row.userId,
      actorEmail: row.actorEmail,
      entityType: row.entityType,
      entityId: row.entityId,
      metadata:
        row.metadata && typeof row.metadata === "object"
          ? (row.metadata as Record<string, unknown>)
          : {},
    }));
  });
}
