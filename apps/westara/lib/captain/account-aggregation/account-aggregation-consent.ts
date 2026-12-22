import "server-only";

/**
 * GDPR consent trail for live bank read — no IBANs, amounts, or tokens.
 */

import {
  AGGREGATION_CONSENT_AUDIT_ACTION,
  type AggregationConnectScope,
  type AggregationConsentEvent,
  type AggregationProviderId,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import { withUserDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

export async function recordAggregationConsentEvent(input: {
  userId: string;
  connectionId: string;
  event: AggregationConsentEvent;
  provider: AggregationProviderId | "unknown";
  /** Extra cluster on a fresh import — card / depot / … Never IBANs. */
  scope?: AggregationConnectScope | null;
}): Promise<void> {
  try {
    logger.info(AGGREGATION_CONSENT_AUDIT_ACTION, {
      userId: input.userId,
      connectionId: input.connectionId,
      event: input.event,
      provider: input.provider,
      ...(input.scope ? { scope: input.scope } : {}),
    });
    await withUserDb(input.userId, async (db) => {
      await db.insert(auditLog).values({
        userId: input.userId,
        action: AGGREGATION_CONSENT_AUDIT_ACTION,
        entityType: "bank_ais_connection",
        entityId: input.connectionId,
        metadata: {
          event: input.event,
          provider: input.provider,
          ...(input.scope ? { scope: input.scope } : {}),
        },
      });
    });
  } catch (err) {
    logger.error("bank.ais_consent_audit_failed", {
      userId: input.userId,
      connectionId: input.connectionId,
      message: err instanceof Error ? err.message : "unknown",
    });
  }
}
