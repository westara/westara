import "server-only";

import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

import { forwardStructuredAnalyticsEvent } from "@/lib/analytics/structured-events";
import {
  type BillingCheckoutSource,
  normalizeBillingCheckoutSource,
} from "@/lib/billing/billing-checkout-source-shared";
import type { SaasSubscriptionPlan } from "@/lib/billing/subscriptions-shared";
import type { PlanId } from "@/lib/entitlements/catalog-shared";
import { logger } from "@/lib/logger";

export type { BillingCheckoutSource } from "@/lib/billing/billing-checkout-source-shared";
export { normalizeBillingCheckoutSource };

export type BillingAnalyticsEvent =
  | "billing.checkout_started"
  | "billing.withdrawal_consent_recorded"
  | "billing.trial_started"
  | "billing.trial_converted"
  | "billing.upgraded_to_family"
  | "billing.downgraded_to_pro"
  | "billing.plan_changed";

type BillingAnalyticsPayload = {
  userId?: string;
  householdId?: string;
  planId?: SaasSubscriptionPlan | PlanId;
  source?: BillingCheckoutSource;
  priorPlanId?: PlanId;
  priorStatus?: string | null;
  subscriptionStatus?: string | null;
};

function captureBillingAnalyticsForE2e(
  event: string,
  props: Record<string, unknown>,
): void {
  if (process.env.E2E_CAPTURE_BILLING_ANALYTICS !== "true") return;
  const path = process.env.E2E_BILLING_ANALYTICS_FILE?.trim();
  if (!path) return;
  try {
    mkdirSync(dirname(path), { recursive: true });
    appendFileSync(
      path,
      `${JSON.stringify({ event, ...props, at: new Date().toISOString() })}\n`,
    );
  } catch {
    /* E2E capture must not break billing */
  }
}

/** Structured billing funnel signals — ready for PostHog or warehouse ingest. */
export function logBillingAnalytics(
  event: BillingAnalyticsEvent,
  payload: BillingAnalyticsPayload,
): void {
  const props = {
    userId: payload.userId,
    householdId: payload.householdId,
    planId: payload.planId,
    source: payload.source,
    priorPlanId: payload.priorPlanId,
    priorStatus: payload.priorStatus,
    subscriptionStatus: payload.subscriptionStatus,
  };
  logger.info(event, props);
  captureBillingAnalyticsForE2e(event, props);
  forwardStructuredAnalyticsEvent(event, props);
}

export function logBillingSubscriptionTransition(input: {
  householdId: string;
  priorPlanId: PlanId;
  priorStatus: string | null;
  nextPlanId: PlanId;
  nextStatus: string | null;
  upgradeSource?: BillingCheckoutSource;
}): void {
  const wasTrialing = input.priorStatus === "trialing";
  const isTrialing = input.nextStatus === "trialing";
  const becameActive =
    wasTrialing && input.nextStatus === "active" && !isTrialing;

  if (isTrialing && input.priorStatus !== "trialing") {
    logBillingAnalytics("billing.trial_started", {
      householdId: input.householdId,
      planId: input.nextPlanId,
      subscriptionStatus: input.nextStatus,
      source: input.upgradeSource,
    });
  }

  if (becameActive) {
    logBillingAnalytics("billing.trial_converted", {
      householdId: input.householdId,
      planId: input.nextPlanId,
      priorPlanId: input.priorPlanId,
      subscriptionStatus: input.nextStatus,
    });
  }

  if (
    input.nextPlanId === "saas_family" &&
    input.priorPlanId !== "saas_family"
  ) {
    logBillingAnalytics("billing.upgraded_to_family", {
      householdId: input.householdId,
      planId: "saas_family",
      priorPlanId: input.priorPlanId,
      source: input.upgradeSource,
      subscriptionStatus: input.nextStatus,
    });
  }

  if (input.nextPlanId === "saas_pro" && input.priorPlanId === "saas_family") {
    logBillingAnalytics("billing.downgraded_to_pro", {
      householdId: input.householdId,
      planId: "saas_pro",
      priorPlanId: input.priorPlanId,
      source: input.upgradeSource,
      subscriptionStatus: input.nextStatus,
    });
  }

  if (
    input.nextPlanId !== input.priorPlanId &&
    (input.nextPlanId === "saas_pro" ||
      input.nextPlanId === "saas_family" ||
      input.nextPlanId === "saas_free")
  ) {
    logBillingAnalytics("billing.plan_changed", {
      householdId: input.householdId,
      planId: input.nextPlanId,
      priorPlanId: input.priorPlanId,
      source: input.upgradeSource,
      subscriptionStatus: input.nextStatus,
    });
  }
}
