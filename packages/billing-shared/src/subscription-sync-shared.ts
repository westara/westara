/** Client-safe SaaS subscription sync helpers. */

import type { PlanId } from "@captain/entitlements-shared/catalog-shared";
import {
  isComplimentaryBillingMode,
  isSignupTrialBillingMode,
  SIGNUP_TRIAL_PLAN_ID,
} from "./signup-trial-shared";
import type { SaasSubscriptionPlan } from "./subscriptions-shared";

export const SOVEREIGN_BILLING_PLAN_IDS = new Set<PlanId>([
  "sovereign_full",
  "sovereign_supporter",
]);

export const SAAS_BILLING_PLAN_IDS = new Set<PlanId>([
  "saas_free",
  "saas_pro",
  "saas_family",
]);

export type SaasPriceIdMap = {
  pro: string | null;
  family: string | null;
  /**
   * Additional known Stripe price IDs (live/legacy GTM offers).
   * Checked after primary env defaults.
   */
  extras?: ReadonlyArray<{
    priceId: string;
    planId: SaasSubscriptionPlan;
  }>;
};

export function isSovereignBillingPlanId(
  planId: string | null | undefined,
): boolean {
  return planId === "sovereign_full" || planId === "sovereign_supporter";
}

export function isSaasBillingPlanId(
  planId: string | null | undefined,
): planId is PlanId {
  return (
    planId === "saas_free" || planId === "saas_pro" || planId === "saas_family"
  );
}

export function isSaasSubscriptionPlan(
  value: string | null | undefined,
): value is SaasSubscriptionPlan {
  return value === "saas_pro" || value === "saas_family";
}

export function planIdFromStripePriceId(
  priceId: string | null | undefined,
  prices: SaasPriceIdMap,
): SaasSubscriptionPlan | "saas_free" | null {
  if (!priceId) return null;
  if (prices.pro && priceId === prices.pro) return "saas_pro";
  if (prices.family && priceId === prices.family) return "saas_family";
  for (const extra of prices.extras ?? []) {
    if (extra.priceId === priceId) return extra.planId;
  }
  return null;
}

/** Merge env defaults with offer price IDs for webhook reverse mapping. */
export function mergeSaasPriceIdMap(
  base: Pick<SaasPriceIdMap, "pro" | "family">,
  offerPrices: ReadonlyArray<{
    priceId: string | null | undefined;
    planId: SaasSubscriptionPlan;
  }>,
): SaasPriceIdMap {
  const seen = new Set<string>();
  if (base.pro) seen.add(base.pro);
  if (base.family) seen.add(base.family);
  const extras: Array<{ priceId: string; planId: SaasSubscriptionPlan }> = [];
  for (const row of offerPrices) {
    const id = row.priceId?.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    extras.push({ priceId: id, planId: row.planId });
  }
  return {
    pro: base.pro,
    family: base.family,
    extras: extras.length > 0 ? extras : undefined,
  };
}

/** Statuses that grant (or retain) paid SaaS entitlements. */
export const ENTITLING_SUBSCRIPTION_STATUSES = new Set([
  "active",
  "trialing",
  "past_due",
]);

export function isActiveSubscriptionStatus(
  status: string | null | undefined,
): boolean {
  if (!status) return false;
  return ENTITLING_SUBSCRIPTION_STATUSES.has(status);
}

/**
 * Sandbox webhooks may store sandbox ids. They must not rewrite the shared
 * plan, status, or period while a live subscription is still entitling.
 */
export function sandboxEventMayRewriteSharedEntitlement(input: {
  mode: "live" | "sandbox";
  liveSubscriptionId: string | null | undefined;
  subscriptionStatus: string | null | undefined;
}): boolean {
  if (input.mode !== "sandbox") return true;
  const liveId = input.liveSubscriptionId?.trim();
  if (!liveId) return true;
  return !isActiveSubscriptionStatus(input.subscriptionStatus);
}

export type HouseholdBillingRow = {
  householdId: string;
  planId: string;
};

export type HouseholdBillingLookupResult = {
  row: HouseholdBillingRow | null;
  conflict: boolean;
};

/**
 * Pure lookup precedence:
 * 1. subscription ID match wins
 * 2. if subscription ID is present but not stored yet (first webhook race),
 *    fall back to customer ID — Stripe webhook payloads are signed
 * 3. customer ID alone when no subscription ID
 * Conflicting subscription vs customer household matches are rejected.
 */
export function resolveHouseholdBillingLookup(input: {
  subscriptionId: string | null;
  customerId: string | null;
  subscriptionMatch: HouseholdBillingRow | null;
  customerMatch: HouseholdBillingRow | null;
}): HouseholdBillingLookupResult {
  const { subscriptionId, customerId, subscriptionMatch, customerMatch } =
    input;

  if (subscriptionId) {
    if (subscriptionMatch) {
      if (
        customerId &&
        customerMatch &&
        customerMatch.householdId !== subscriptionMatch.householdId
      ) {
        return { row: null, conflict: true };
      }
      return { row: subscriptionMatch, conflict: false };
    }
    // Sub id not on any row yet (e.g. invoice.payment_failed before first write).
    if (customerId && customerMatch) {
      return { row: customerMatch, conflict: false };
    }
    return { row: null, conflict: false };
  }

  if (customerId && customerMatch) {
    return { row: customerMatch, conflict: false };
  }

  return { row: null, conflict: false };
}

/** Why a SaaS Stripe sync did not apply — drives webhook retry vs ack. */
export type SubscriptionSyncSkipReason =
  | "wrong_mode"
  | "missing_subscription"
  | "household_not_found"
  | "comped_protected"
  | "sovereign_row"
  | "not_saas_household"
  | "patch_rejected"
  | "lookup_conflict"
  /** Live Stripe state no longer matches the event (out-of-order delivery). */
  | "stale_event"
  /** Event is for a subscription other than the household's entitling one. */
  | "foreign_subscription"
  /** Demo tenant. Ack the event; do not retry and do not write billing. */
  | "demo_tenant"
  /**
   * Sandbox event for a household that is not a fixture or allowlisted
   * test account. Ack; do not grant paid access.
   */
  | "sandbox_household";

/** Live statuses for which an `invoice.payment_failed` may mark past due. */
export function isPaymentFailedSubscriptionStatus(
  status: string | null | undefined,
): boolean {
  return status === "past_due" || status === "unpaid";
}

/**
 * True when a patch from a subscription other than the stored one would
 * displace a still-entitling subscription without itself being a healthy
 * replacement (active/trialing). Orphan/duplicate subscriptions must not
 * downgrade the household.
 */
export function isForeignSubscriptionDowngrade(input: {
  storedSubscriptionId: string | null | undefined;
  storedSubscriptionStatus: string | null | undefined;
  patchSubscriptionId: string | null | undefined;
  patchSubscriptionStatus: string | null | undefined;
}): boolean {
  const stored = input.storedSubscriptionId?.trim() || null;
  const incoming = input.patchSubscriptionId?.trim() || null;
  if (!stored || !incoming || stored === incoming) return false;
  if (!isActiveSubscriptionStatus(input.storedSubscriptionStatus)) return false;
  return (
    input.patchSubscriptionStatus !== "active" &&
    input.patchSubscriptionStatus !== "trialing"
  );
}

/**
 * Transient skips release the claim so Stripe retries.
 *
 * `household_not_found` retries only for `checkout.session.completed`, which
 * can arrive before the household billing row commits. Later invoice and
 * subscription events for an unknown household are orphans: ack them. Retrying
 * those reports a permanent miss (Sentry) and never links a row.
 */
export function isRetryableSubscriptionSyncSkip(
  reason: SubscriptionSyncSkipReason | undefined,
  eventType?: string,
): boolean {
  if (reason === "household_not_found") {
    return eventType === "checkout.session.completed";
  }
  return reason === "missing_subscription" || reason === "lookup_conflict";
}

/**
 * Comped and product-trial households ignore Stripe downgrades;
 * paid activations clear complimentary state.
 */
export function shouldApplyStripePatchToCompedHousehold(input: {
  billingMode: string | null | undefined;
  patchPlanId: string;
  patchSubscriptionStatus?: string | null;
}): boolean {
  if (!isComplimentaryBillingMode(input.billingMode)) return true;
  if (!isSaasSubscriptionPlan(input.patchPlanId)) return false;
  return isActiveSubscriptionStatus(input.patchSubscriptionStatus);
}

export function resolveSaasPlanFromStripeSubscription(input: {
  status: string;
  priceId?: string | null;
  metadataTargetPlan?: string | null;
  prices: SaasPriceIdMap;
  /**
   * Current household plan_id. When Stripe price reverse-map misses (rotated
   * price ID) but the sub is still entitling, keep a prior paid plan instead of
   * silently downgrading to Free.
   */
  previousPlanId?: string | null;
}): PlanId {
  if (!isActiveSubscriptionStatus(input.status)) {
    return "saas_free";
  }

  const fromPrice = planIdFromStripePriceId(input.priceId, input.prices);
  if (fromPrice && fromPrice !== "saas_free") {
    return fromPrice;
  }

  if (isSaasSubscriptionPlan(input.metadataTargetPlan)) {
    return input.metadataTargetPlan;
  }

  if (isSaasSubscriptionPlan(input.previousPlanId)) {
    return input.previousPlanId;
  }

  return "saas_free";
}

/** Terminal Stripe statuses that must not grant paid SaaS entitlements. */
export const TERMINAL_SUBSCRIPTION_STATUSES = new Set([
  "canceled",
  "unpaid",
  "incomplete_expired",
]);

/**
 * Statuses that must not grant paid entitlements even if plan_id is still paid
 * (partial checkout / incomplete payment).
 */
export const NON_ENTITLING_SUBSCRIPTION_STATUSES = new Set([
  ...TERMINAL_SUBSCRIPTION_STATUSES,
  "incomplete",
  "paused",
]);

/**
 * Defense in depth: if `subscription_status` is non-entitling but `plan_id` was
 * not downgraded (partial sync / incomplete checkout), treat as Free for reads.
 * Product signup trial is always Solo (bank connect + sync) even if `plan_id`
 * drifted. Comped and other complimentary modes keep their stored plan.
 */
export function effectiveSaasPlanIdForEntitlements(input: {
  planId: string;
  billingMode?: string | null;
  subscriptionStatus?: string | null;
}): PlanId | null {
  if (isSignupTrialBillingMode(input.billingMode)) {
    return SIGNUP_TRIAL_PLAN_ID;
  }
  if (!isSaasBillingPlanId(input.planId)) return null;
  if (isComplimentaryBillingMode(input.billingMode)) {
    return input.planId as PlanId;
  }
  const status = input.subscriptionStatus?.trim() || null;
  if (
    status &&
    NON_ENTITLING_SUBSCRIPTION_STATUSES.has(status) &&
    input.planId !== "saas_free"
  ) {
    return "saas_free";
  }
  return input.planId as PlanId;
}
