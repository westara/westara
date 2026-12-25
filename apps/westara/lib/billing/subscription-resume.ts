import "server-only";

import { loadSaasBillingRow } from "@/lib/billing/load-saas-billing-row";
import { assertSaaSSubscriptionsEnabled } from "@/lib/billing/mode";
import { getStripeClient } from "@/lib/billing/stripe-client";
import { resolveStripeAccountMode } from "@/lib/billing/stripe-mode";
import {
  buildResumeSubscriptionParams,
  resolveSubscriptionCancelState,
  type SubscriptionCancelState,
} from "@/lib/billing/subscription-cancel-shared";
import { SubscriptionError } from "@/lib/billing/subscription-errors";
import { syncFromSubscription } from "@/lib/billing/subscription-sync";
import {
  nextPaymentFromStripeSubscription,
  type SaasNextPayment,
} from "@/lib/billing/subscriptions-shared";
import { getPrimaryHouseholdForUser } from "@/lib/entitlements/household";
import { logger } from "@/lib/logger";

/**
 * Live pending-cancel state for the Billing panel. The DB row has no cancel
 * column, so the panel reads `cancel_at_period_end` / `cancel_at` straight from
 * Stripe. Returns null on any Stripe error (panel falls back to DB fields).
 */
export async function loadLiveSubscriptionCancelState(
  subscriptionId: string,
): Promise<
  | (SubscriptionCancelState & {
      interval: "month" | "year" | null;
      nextPayment: SaasNextPayment | null;
    })
  | null
> {
  await resolveStripeAccountMode();
  try {
    const subscription =
      await getStripeClient().subscriptions.retrieve(subscriptionId);
    const interval = subscription.items.data[0]?.price?.recurring?.interval;
    return {
      ...resolveSubscriptionCancelState(subscription),
      interval:
        interval === "year" ? "year" : interval === "month" ? "month" : null,
      nextPayment: nextPaymentFromStripeSubscription(subscription),
    };
  } catch (error) {
    logger.warn("stripe.subscription.cancel_state_failed", {
      subscriptionId,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/**
 * Undo a pending customer cancel (explicit "Resume subscription" action).
 * Owner only — same auth as checkout and the customer portal.
 */
export async function resumeHouseholdSubscription(
  userId: string,
): Promise<{ resumed: boolean }> {
  assertSaaSSubscriptionsEnabled();

  const household = await getPrimaryHouseholdForUser(userId);
  if (household?.role !== "owner") {
    throw new SubscriptionError("OWNER_REQUIRED");
  }

  const billing = await loadSaasBillingRow(household.id);
  if (!billing) {
    throw new SubscriptionError("SAAS_HOUSEHOLD_REQUIRED");
  }
  if (!billing.stripeSubscriptionId) {
    throw new SubscriptionError("RESUME_NO_SUBSCRIPTION");
  }

  const stripe = getStripeClient();
  const subscription = await stripe.subscriptions.retrieve(
    billing.stripeSubscriptionId,
  );
  if (!resolveSubscriptionCancelState(subscription).cancelPending) {
    return { resumed: false };
  }
  const params = buildResumeSubscriptionParams(subscription);
  if (!params) return { resumed: false };

  const updated = await stripe.subscriptions.update(subscription.id, params);
  // Webhook (customer.subscription.updated) syncs too; this keeps the UI fresh.
  await syncFromSubscription(updated);
  return { resumed: true };
}
