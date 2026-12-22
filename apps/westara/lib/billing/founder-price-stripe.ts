import "server-only";

import type Stripe from "stripe";

import {
  asFounderInterval,
  decideStripeFounderChange,
  founderCheckoutMetadata,
  founderIdFromCatalogPrice,
  founderKeepMetadata,
  isFounderBookingTime,
  readStripeFounderState,
} from "@/lib/billing/founder-price-shared";
import { getStripeClient } from "@/lib/billing/stripe-client";
import { SubscriptionError } from "@/lib/billing/subscription-errors";
import type { SaasSubscriptionPlan } from "@/lib/billing/subscriptions-shared";
import {
  loadCatalogPriceIdsForPlan,
  resolveInAppSubscriptionChangePriceId,
} from "@/lib/billing/subscriptions-yearly-checkout";
import { logger } from "@/lib/logger";

/**
 * In-app change on a live Stripe subscription, with the founder price.
 * Returns the item price and the founder metadata to merge into the update.
 */
export async function resolveFounderAwareSubscriptionChange(input: {
  subscription: Stripe.Subscription;
  /** Household plan; used only when the subscription has no target_plan_id. */
  currentPlanId: string;
  targetPlan: SaasSubscriptionPlan;
  preferInterval?: "month" | "year";
}): Promise<{ priceId: string; metadata: Record<string, string> }> {
  const item = input.subscription.items.data[0];
  const rawInterval = item?.price?.recurring?.interval;
  const currentInterval = asFounderInterval(rawInterval);
  const currentPriceId = item?.price?.id ?? null;
  // The plan the Stripe subscription is on. Checkout and every in-app change
  // write target_plan_id; the household row can lag (orphan recovery).
  const currentPlanId =
    input.subscription.metadata?.target_plan_id?.trim() || input.currentPlanId;

  const state = readStripeFounderState({
    metadata: input.subscription.metadata,
    startDateSec: input.subscription.start_date,
    currentPlanId,
    currentInterval,
    currentPriceId,
  });
  const decision = decideStripeFounderChange({
    state,
    currentPlanId,
    targetPlanId: input.targetPlan,
    currentInterval,
    requestedInterval: input.preferInterval,
    currentPriceId,
  });

  if (decision.kind === "founder") {
    return { priceId: decision.priceId, metadata: decision.metadata };
  }

  const listPriceId = await resolveInAppSubscriptionChangePriceId({
    targetPlan: input.targetPlan,
    currentInterval: rawInterval,
    preferInterval: input.preferInterval,
  });
  if (decision.kind === "list") {
    return { priceId: listPriceId, metadata: decision.metadata };
  }

  // Founder without a stored id for the target interval (booked before the
  // stamp shipped). The catalog id counts only if it existed by the cutoff.
  if (!state.founder) {
    throw new SubscriptionError("SUBSCRIPTION_PRICE_NOT_CONFIGURED");
  }
  const price = await getStripeClient().prices.retrieve(listPriceId);
  const founderId = founderIdFromCatalogPrice({
    catalogPriceId: listPriceId,
    catalogPriceCreatedSec: price.created,
  });
  if (!founderId) {
    // Fail safe: do not move a founder onto a newer, higher list price.
    logger.warn("billing.founder_price.unresolved", {
      subscriptionId: input.subscription.id,
      planId: currentPlanId,
      targetInterval: decision.targetInterval,
    });
    throw new SubscriptionError("SUBSCRIPTION_PRICE_NOT_CONFIGURED");
  }
  return {
    priceId: founderId,
    metadata: founderKeepMetadata({
      planId: state.planId,
      monthPriceId:
        decision.targetInterval === "month" ? founderId : state.monthPriceId,
      yearPriceId:
        decision.targetInterval === "year" ? founderId : state.yearPriceId,
    }),
  };
}

/**
 * Founder stamp for a new Stripe checkout session: the monthly and yearly
 * catalog ids shown for the plan now. Empty after the cutoff. A failed
 * catalog read still stamps what is known and never blocks checkout.
 */
export async function founderMetadataForCheckout(
  plan: SaasSubscriptionPlan,
  now: Date = new Date(),
): Promise<Record<string, string>> {
  if (!isFounderBookingTime(now)) return {};
  let ids: { monthPriceId: string | null; yearPriceId: string | null };
  try {
    ids = await loadCatalogPriceIdsForPlan(plan);
  } catch {
    ids = { monthPriceId: null, yearPriceId: null };
  }
  return founderCheckoutMetadata({ planId: plan, ...ids, now });
}
