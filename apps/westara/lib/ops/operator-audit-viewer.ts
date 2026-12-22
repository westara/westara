import "server-only";

import { and, desc, eq, gte, ilike, inArray, lte, sql } from "drizzle-orm";

import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { auditLog } from "@/lib/db/schema";
import {
  allowedAuditActionsForRoles,
  auditLogScopeSqlForRoles,
  roleMayViewAuditAction,
} from "@/lib/ops/audit-scope-shared";
import type { OpsAuditActionCategory } from "@/lib/ops/operator-audit-groups-shared";
import {
  auditActionPrefixForCategory,
  PLATFORM_AUDIT_ACTIONS,
} from "@/lib/ops/operator-audit-groups-shared";
import {
  type OpsAuditLogRow,
  summarizeAuditMetadata,
} from "@/lib/ops/operator-audit-shared";
import type { StaffRole } from "@/lib/ops/staff-roles-shared";

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 200;

export type OperatorAuditSearchInput = {
  roles: StaffRole[];
  action?: string;
  actionCategory?: Exclude<OpsAuditActionCategory, "all">;
  actorUserId?: string;
  actorEmail?: string;
  entityId?: string;
  from?: Date;
  to?: Date;
  limit?: number;
};

function mapAuditRow(row: {
  id: number;
  createdAt: Date;
  userId: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadata: unknown;
  actorEmail: string | null;
}): OpsAuditLogRow {
  const { summary, record } = summarizeAuditMetadata(row.metadata);
  return {
    id: row.id,
    createdAt: row.createdAt.toISOString(),
    actorUserId: row.userId,
    actorEmail: row.actorEmail,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    metadataSummary: summary,
    metadata: record,
  };
}

/**
 * Cross-tenant operator audit read — ops.* / cron.* / staff dogfood data.*
 * via service connection. Never joins wealth tables or returns monetary fields.
 */
export async function searchOperatorAuditLog(
  input: OperatorAuditSearchInput,
): Promise<OpsAuditLogRow[]> {
  const allowed = allowedAuditActionsForRoles(input.roles);
  if (allowed !== "all" && allowed.length === 0) {
    return [];
  }

  const limit = Math.min(MAX_LIMIT, Math.max(1, input.limit ?? DEFAULT_LIMIT));

  return withServiceDb(async (db) => {
    const scope = auditLogScopeSqlForRoles(input.roles);
    if (scope === "none") return [];

    const conditions = [
      scope === "ops_and_cron_and_data"
        ? sql`(
            ${auditLog.action} like 'ops.%'
            or ${auditLog.action} like 'cron.%'
            or ${auditLog.action} like 'data.%'
          )`
        : sql`${auditLog.action} like 'ops.%'`,
    ];

    if (allowed !== "all") {
      conditions.push(inArray(auditLog.action, [...allowed]));
    }

    if (input.action?.trim()) {
      conditions.push(eq(auditLog.action, input.action.trim()));
    } else if (input.actionCategory) {
      const prefix = auditActionPrefixForCategory(input.actionCategory);
      if (input.actionCategory === "platform") {
        conditions.push(inArray(auditLog.action, [...PLATFORM_AUDIT_ACTIONS]));
      } else if (input.actionCategory === "billing") {
        conditions.push(
          sql`(${auditLog.action} like 'ops.comped_%' or ${auditLog.action} like 'ops.gtm_%')`,
        );
      } else {
        conditions.push(sql`${auditLog.action} like ${`${prefix}%`}`);
      }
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
        .limit(20);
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

    return rows.map(mapAuditRow);
  });
}

export async function getOperatorAuditEntry(
  roles: StaffRole[],
  id: number,
): Promise<OpsAuditLogRow | null> {
  return withServiceDb(async (db) => {
    const [row] = await db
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
      .where(
        and(
          eq(auditLog.id, id),
          sql`(
            ${auditLog.action} like 'ops.%'
            or ${auditLog.action} like 'cron.%'
            or ${auditLog.action} like 'data.%'
          )`,
        ),
      )
      .limit(1);

    if (!row || !roleMayViewAuditAction(roles, row.action)) {
      return null;
    }

    return mapAuditRow(row);
  });
}
