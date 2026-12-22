/**
 * Durable § 356 Abs. 5 BGB dual-consent audit trail.
 * Complements Stripe session/subscription metadata (which can be rewritten).
 */
import "server-only";

import {
  hasValidWithdrawalEarlyPerformanceConsent,
  WITHDRAWAL_CONSENT_VERSION,
  type WithdrawalEarlyPerformanceConsent,
} from "@captain/billing-shared";

import { logBillingAnalytics } from "@/lib/billing/billing-analytics";
import type { BillingCheckoutSource } from "@/lib/billing/billing-checkout-source-shared";
import type { SaasSubscriptionPlan } from "@/lib/billing/subscriptions-shared";
import { withOwnerDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

export const WITHDRAWAL_CONSENT_AUDIT_ACTION = "billing.withdrawal_consent";

export type WithdrawalConsentAuditInput = {
  userId: string;
  householdId: string;
  planId: SaasSubscriptionPlan;
  paymentMethod: "stripe" | "btcpay";
  source?: BillingCheckoutSource;
  consent: WithdrawalEarlyPerformanceConsent;
  /** When the consumer affirmed (ISO). Defaults to now. */
  consentedAtIso?: string;
  /** Optional Stripe Checkout session id once known. */
  stripeCheckoutSessionId?: string | null;
  /** In-app plan change vs new Checkout session. */
  mode?: "checkout" | "upgraded";
};

/**
 * Best-effort durable record: audit_log + structured analytics.
 * Never throws — checkout must not fail because the audit path failed.
 */
export async function recordWithdrawalConsentAudit(
  input: WithdrawalConsentAuditInput,
): Promise<void> {
  if (!hasValidWithdrawalEarlyPerformanceConsent(input.consent)) {
    logger.warn("billing.withdrawal_consent.skipped_invalid", {
      userId: input.userId,
      householdId: input.householdId,
    });
    return;
  }

  const consentedAt = input.consentedAtIso ?? new Date().toISOString();
  const metadata = {
    planId: input.planId,
    paymentMethod: input.paymentMethod,
    source: input.source ?? "usage_tab",
    mode: input.mode ?? "checkout",
    consentVersion: WITHDRAWAL_CONSENT_VERSION,
    requestEarlyPerformance: true,
    acknowledgeLossOfWithdrawal: true,
    consentedAt,
    ...(input.stripeCheckoutSessionId
      ? { stripeCheckoutSessionId: input.stripeCheckoutSessionId }
      : {}),
  };

  try {
    await withOwnerDb(async (db) => {
      await db.insert(auditLog).values({
        userId: input.userId,
        action: WITHDRAWAL_CONSENT_AUDIT_ACTION,
        entityType: "household",
        entityId: input.householdId,
        metadata,
      });
    });
  } catch (error) {
    logger.error("billing.withdrawal_consent.audit_insert_failed", {
      userId: input.userId,
      householdId: input.householdId,
      message: error instanceof Error ? error.message : String(error),
    });
  }

  logBillingAnalytics("billing.withdrawal_consent_recorded", {
    userId: input.userId,
    householdId: input.householdId,
    planId: input.planId,
    source: input.source,
  });
}
