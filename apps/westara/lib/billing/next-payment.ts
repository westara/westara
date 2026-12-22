import "server-only";

import { getStripeClient } from "@/lib/billing/stripe-client";
import { resolveStripeAccountMode } from "@/lib/billing/stripe-mode";
import {
  nextPaymentFromStripeSubscription,
  type SaasNextPayment,
} from "@/lib/billing/subscriptions-shared";
import { logger } from "@/lib/logger";

/** Stripe read for the next-payment card. A miss leaves the panel usable. */
export async function loadStripeNextPayment(
  subscriptionId: string,
): Promise<SaasNextPayment | null> {
  await resolveStripeAccountMode();
  try {
    const subscription =
      await getStripeClient().subscriptions.retrieve(subscriptionId);
    return nextPaymentFromStripeSubscription(subscription);
  } catch (error) {
    logger.warn("billing.panel.next_payment_lookup_failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}
