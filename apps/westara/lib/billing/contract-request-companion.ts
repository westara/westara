/**
 * The other Stripe account's subscription on a contract request.
 * The primary id is cancelled with the active client. This one runs inside
 * its own account mode so a live id is never sent to the sandbox account.
 */
import "server-only";

import type { ContractStripeAction } from "@/lib/billing/contract-request-shared";
import { createContractStripePort } from "@/lib/billing/contract-request-stripe";
import {
  getStripeClient,
  runWithStripeAccountMode,
} from "@/lib/billing/stripe-client";
import { isStripeResourceMissingError } from "@/lib/billing/stripe-error-shared";
import { stripeIdForMode } from "@/lib/billing/stripe-mode-ids";
import type { StripeAccountMode } from "@/lib/billing/stripe-mode-shared";
import { logger } from "@/lib/logger";

/** Primary id for the active mode, plus the other column when it differs. */
export function contractEmailStripeIds(input: {
  mode: StripeAccountMode | null;
  stripeSubscriptionId: string | null;
  stripeSubscriptionIdSandbox: string | null;
}): {
  stripeSubscriptionId: string | null;
  companionStripeSubscriptionId: string | null;
  companionStripeMode: StripeAccountMode | null;
} {
  if (!input.mode) {
    return {
      stripeSubscriptionId: null,
      companionStripeSubscriptionId: null,
      companionStripeMode: null,
    };
  }
  const primary = stripeIdForMode(input, input.mode, "subscription");
  const companionMode: StripeAccountMode =
    input.mode === "live" ? "sandbox" : "live";
  const companion = stripeIdForMode(input, companionMode, "subscription");
  if (!companion || companion === primary) {
    return {
      stripeSubscriptionId: primary,
      companionStripeSubscriptionId: null,
      companionStripeMode: null,
    };
  }
  return {
    stripeSubscriptionId: primary,
    companionStripeSubscriptionId: companion,
    companionStripeMode: companionMode,
  };
}

/**
 * Apply the same cancel to the companion subscription.
 * A missing resource on that account is already gone. A missing mode secret
 * or any other Stripe error leaves the request unended.
 */
export async function settleCompanionStripeSubscription(input: {
  requestId: string;
  action: ContractStripeAction;
  subscriptionId: string;
  mode: StripeAccountMode;
  cancelAt: Date | null;
}): Promise<{ ok: boolean }> {
  if (
    input.action !== "set_cancel_at_period_end" &&
    input.action !== "set_cancel_at_date" &&
    input.action !== "cancel_immediately"
  ) {
    return { ok: true };
  }
  try {
    await runWithStripeAccountMode(input.mode, async () => {
      const port = createContractStripePort(getStripeClient());
      const key = `contract-request:${input.requestId}:companion_${input.action}`;
      if (input.action === "set_cancel_at_period_end") {
        await port.setCancelAtPeriodEnd(input.subscriptionId, key);
      } else if (input.action === "set_cancel_at_date" && input.cancelAt) {
        await port.setCancelAt(input.subscriptionId, input.cancelAt, key);
      } else if (input.action === "cancel_immediately") {
        await port.cancelNow(input.subscriptionId, key);
      }
    });
    return { ok: true };
  } catch (error) {
    if (isStripeResourceMissingError(error)) return { ok: true };
    logger.warn("contract_request.companion_stripe_failed", {
      id: input.requestId,
      action: input.action,
      mode: input.mode,
      message: error instanceof Error ? error.message : String(error),
    });
    return { ok: false };
  }
}
