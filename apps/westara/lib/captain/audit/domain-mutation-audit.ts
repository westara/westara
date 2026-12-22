import "server-only";

import type { DomainMutationAction } from "@/lib/captain/audit/domain-mutation-audit-shared";
import { sanitizeDomainMutationMetadata } from "@/lib/captain/audit/domain-mutation-audit-shared";
import { withOwnerDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";
import { isStaffUser } from "@/lib/ops/staff-roles";

/**
 * Record a product data mutation for staff dogfooding only.
 * No-ops for normal captains. Never throws. Metadata is stripped of money/PII keys.
 */
export async function recordStaffDomainMutation(input: {
  actorUserId: string;
  action: DomainMutationAction;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const { actorUserId, action, entityType, entityId, metadata } = input;

  try {
    const staff = await isStaffUser(actorUserId);
    if (!staff) return;

    const safeMeta = sanitizeDomainMutationMetadata(metadata);

    logger.info(action, {
      userId: actorUserId,
      entityType,
      entityId,
      ...safeMeta,
    });

    await withOwnerDb(async (db) => {
      await db.insert(auditLog).values({
        userId: actorUserId,
        action,
        entityType: entityType ?? null,
        entityId: entityId ?? null,
        metadata: safeMeta,
      });
    });
  } catch (err) {
    logger.error("data.mutation_audit_failed", {
      action,
      userId: actorUserId,
      message: err instanceof Error ? err.message : "unknown",
    });
  }
}
