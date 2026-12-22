import "server-only";

import { eq } from "drizzle-orm";
import {
  getStripeClient,
  runWithStripeAccountMode,
} from "@/lib/billing/stripe-client";
import { isStripeResourceMissingError } from "@/lib/billing/stripe-error-shared";
import {
  resolveStripeAccountMode,
  StripeModeConfigError,
  StripeModeNotConfiguredError,
} from "@/lib/billing/stripe-mode";
import type { StripeAccountMode } from "@/lib/billing/stripe-mode-shared";
import { withServiceDb } from "@/lib/db";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { logger } from "@/lib/logger";

/** Cancel active Stripe subscription before household delete (best-effort). */
export async function cancelHouseholdStripeSubscription(
  householdId: string,
): Promise<void> {
  try {
    await resolveStripeAccountMode();
  } catch (error) {
    if (!(error instanceof StripeModeNotConfiguredError)) throw error;
    // Each stored subscription still cancels with that mode's own keys.
    logger.warn("billing.subscription.cancel_stripe_mode_not_configured", {
      householdId,
    });
  }

  const [row] = await withServiceDb(async (db) =>
    db
      .select({
        stripeSubscriptionId: householdBilling.stripeSubscriptionId,
        stripeSubscriptionIdSandbox:
          householdBilling.stripeSubscriptionIdSandbox,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, householdId))
      .limit(1),
  );

  const targets: Array<{ mode: StripeAccountMode; subscriptionId: string }> =
    [];
  const liveId = row?.stripeSubscriptionId?.trim();
  const sandboxId = row?.stripeSubscriptionIdSandbox?.trim();
  if (liveId) targets.push({ mode: "live", subscriptionId: liveId });
  if (sandboxId && sandboxId !== liveId) {
    targets.push({ mode: "sandbox", subscriptionId: sandboxId });
  }
  if (targets.length === 0) return;

  for (const target of targets) {
    await cancelOne(householdId, target.mode, target.subscriptionId);
  }
}

async function cancelOne(
  householdId: string,
  mode: StripeAccountMode,
  subscriptionId: string,
): Promise<void> {
  try {
    await runWithStripeAccountMode(mode, async () => {
      const stripe = getStripeClient();
      await stripe.subscriptions.cancel(subscriptionId);
    });
    logger.info("billing.subscription.cancelled_on_household_delete", {
      householdId,
      subscriptionId,
      mode,
    });
  } catch (error) {
    if (
      error instanceof StripeModeConfigError ||
      error instanceof StripeModeNotConfiguredError
    ) {
      logger.warn("billing.subscription.cancel_skipped_mode_unconfigured", {
        householdId,
        subscriptionId,
        mode,
      });
      throw new Error(
        "Could not cancel the active subscription. Use Manage Billing to cancel first.",
      );
    }
    // Already gone in Stripe (or fake/orphan test id) — do not block household purge.
    if (isStripeResourceMissingError(error)) {
      logger.info("billing.subscription.already_absent_on_household_delete", {
        householdId,
        subscriptionId,
        message: error instanceof Error ? error.message : String(error),
      });
      return;
    }

    logger.warn("billing.subscription.cancel_failed_on_household_delete", {
      householdId,
      subscriptionId,
      message: error instanceof Error ? error.message : String(error),
    });
    throw new Error(
      "Could not cancel the active subscription. Use Manage Billing to cancel first.",
    );
  }
}
