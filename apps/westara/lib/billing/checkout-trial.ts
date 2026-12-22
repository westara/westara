import "server-only";

import { and, eq, isNull } from "drizzle-orm";
import type Stripe from "stripe";

import { getSaasTrialDays } from "@/lib/billing/config";
import {
  hasConsumedSignupTrial,
  resolveCheckoutTrialDays,
  stripeSubscriptionsIncludeTrial,
} from "@/lib/billing/signup-trial-shared";
import { getStripeClient } from "@/lib/billing/stripe-client";
import { resolveStripeAccountMode } from "@/lib/billing/stripe-mode";
import type { SaasSubscriptionPlan } from "@/lib/billing/subscriptions-shared";
import { withServiceDb } from "@/lib/db";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { logger } from "@/lib/logger";

/**
 * One trial per household: record that the household has had its trial.
 * Reuses `signup_trial_used_at` (no migration). Only fills a NULL, so the
 * original signup-trial timestamp is never overwritten. Does not touch plan,
 * status, or any running trial.
 */
export async function markHouseholdTrialUsed(
  householdId: string,
  reason: "stripe_checkout_trial" | "stripe_trial_history",
  at: Date = new Date(),
): Promise<boolean> {
  const rows = await withServiceDb(async (db) =>
    db
      .update(householdBilling)
      .set({ signupTrialUsedAt: at, updatedAt: at })
      .where(
        and(
          eq(householdBilling.householdId, householdId),
          isNull(householdBilling.signupTrialUsedAt),
        ),
      )
      .returning({ householdId: householdBilling.householdId }),
  );
  const marked = rows.length > 0;
  if (marked) {
    logger.info("billing.trial.marked_used", { householdId, reason });
  }
  return marked;
}

/** Any past or present Stripe subscription of this customer had a trial. */
export async function stripeCustomerHadTrial(
  stripeCustomerId: string,
): Promise<boolean> {
  await resolveStripeAccountMode();
  const listed = await getStripeClient().subscriptions.list({
    customer: stripeCustomerId,
    status: "all",
    limit: 100,
  });
  return stripeSubscriptionsIncludeTrial(listed.data);
}

/**
 * Checkout trial days for one target plan. Single source for the billing
 * panel and Stripe Checkout so the card copy matches what Checkout applies.
 * Callers must `ensurePlatformRuntimeSettingsLoaded()` first (Ops trial days).
 */
export function computeCheckoutTrialDays(input: {
  targetPlanId: SaasSubscriptionPlan;
  signupTrialUsedAt: Date | string | null | undefined;
  isSignupTrialActive: boolean;
  hadStripeTrial: boolean;
  offerOverride?: number | null;
}): number {
  return resolveCheckoutTrialDays({
    targetPlanId: input.targetPlanId,
    configuredTrialDays: getSaasTrialDays(),
    offerOverride: input.offerOverride,
    isSignupTrialActive: input.isSignupTrialActive,
    signupTrialConsumed: hasConsumedSignupTrial(input.signupTrialUsedAt),
    hadStripeTrial: input.hadStripeTrial,
  });
}

function hasStripeRef(value: unknown): boolean {
  if (!value) return false;
  if (typeof value === "string") return value.trim().length > 0;
  return typeof value === "object" && "id" in value;
}

/**
 * True when Stripe can charge this subscription's next invoice off-session:
 * a subscription default payment method/source, or the customer's invoice
 * default (set by Checkout or the portal "add payment method" flow).
 * Attached-but-not-default cards are not used by Stripe for invoices.
 */
export async function subscriptionHasPaymentMethod(
  subscription: Pick<
    Stripe.Subscription,
    "customer" | "default_payment_method" | "default_source"
  >,
): Promise<boolean> {
  if (
    hasStripeRef(subscription.default_payment_method) ||
    hasStripeRef(subscription.default_source)
  ) {
    return true;
  }
  const customerId =
    typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer?.id;
  if (!customerId) return false;
  await resolveStripeAccountMode();
  const customer = await getStripeClient().customers.retrieve(customerId);
  if (!customer || ("deleted" in customer && customer.deleted)) return false;
  return (
    hasStripeRef(customer.invoice_settings?.default_payment_method) ||
    hasStripeRef(customer.default_source)
  );
}
