import "server-only";

import { eq } from "drizzle-orm";

import { isStripeConfigured } from "@/lib/billing/config";
import {
  contractRequestDbStore,
  createContractStripePort,
} from "@/lib/billing/contract-request-adapters";
import {
  resolveWithdrawalWindowStatus,
  withdrawalWindowEndsAt,
} from "@/lib/billing/contract-request-shared";
import type { ContractWindowSnapshot } from "@/lib/billing/contract-window-shared";
import { getStripeClient } from "@/lib/billing/stripe-client";
import {
  resolveStripeAccountMode,
  StripeModeNotLoadedError,
} from "@/lib/billing/stripe-mode";
import { stripeIdForMode } from "@/lib/billing/stripe-mode-ids";
import { isSaasPlanId } from "@/lib/billing/subscriptions-shared";
import { withServiceDb } from "@/lib/db";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { getPrimaryHouseholdForUser } from "@/lib/entitlements/household";
import { logger } from "@/lib/logger";

/** Household/billing/consent read failed; distinct from a legitimate unknown. */
export class ContractWindowUnavailableError extends Error {
  constructor() {
    super("contract_window_unavailable");
    this.name = "ContractWindowUnavailableError";
  }
}

/** Informational only — never gates the withdrawal function. */
export async function resolveContractWindowForUser(
  userId: string,
): Promise<ContractWindowSnapshot> {
  const unknown: ContractWindowSnapshot = {
    hasPaidContract: false,
    status: "unknown",
    endsAt: null,
  };
  try {
    const household = await getPrimaryHouseholdForUser(userId);
    if (household?.role !== "owner") return unknown;

    const [row] = await withServiceDb(async (db) =>
      db
        .select({
          planId: householdBilling.planId,
          paymentMethod: householdBilling.paymentMethod,
          stripeSubscriptionId: householdBilling.stripeSubscriptionId,
          stripeSubscriptionIdSandbox:
            householdBilling.stripeSubscriptionIdSandbox,
        })
        .from(householdBilling)
        .where(eq(householdBilling.householdId, household.id))
        .limit(1),
    );
    if (!row || !isSaasPlanId(row.planId)) return unknown;

    const hasAnyStripeSub = Boolean(
      row.stripeSubscriptionId || row.stripeSubscriptionIdSandbox,
    );
    if (!hasAnyStripeSub && row.paymentMethod !== "btcpay") {
      return unknown;
    }

    // Resolve Stripe mode only when a Stripe subscription actually exists.
    // A miss throws — never assume live.
    const subscriptionId = hasAnyStripeSub
      ? stripeIdForMode(row, await resolveStripeAccountMode(), "subscription")
      : null;
    const hasPaidContract =
      Boolean(subscriptionId) || row.paymentMethod === "btcpay";
    if (!hasPaidContract) return unknown;

    let concludedAt: Date | null = null;
    if (subscriptionId && isStripeConfigured()) {
      const sub = await createContractStripePort(getStripeClient())
        .retrieve(subscriptionId)
        .catch(() => null);
      concludedAt = sub?.startedAt ?? null;
    }
    if (!concludedAt) {
      concludedAt =
        (await contractRequestDbStore.latestConsent(household.id))?.at ?? null;
    }
    return {
      hasPaidContract,
      status: resolveWithdrawalWindowStatus(concludedAt, new Date()),
      endsAt: concludedAt
        ? withdrawalWindowEndsAt(concludedAt).toISOString()
        : null,
    };
  } catch (error) {
    if (error instanceof StripeModeNotLoadedError) throw error;
    logger.warn("billing.contract_window_failed", {
      userId,
      message: error instanceof Error ? error.message : String(error),
    });
    // A failed household/billing/consent read is "unavailable", not a
    // confirmed "unknown" — the route maps this to 503.
    throw new ContractWindowUnavailableError();
  }
}
