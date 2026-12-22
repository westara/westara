import "server-only";

import { eq } from "drizzle-orm";

import {
  resolveStripeAccountMode,
  StripeModeNotConfiguredError,
} from "@/lib/billing/stripe-mode";
import { stripeIdForMode } from "@/lib/billing/stripe-mode-ids";
import type { StripeAccountMode } from "@/lib/billing/stripe-mode-shared";
import { isActiveSubscriptionStatus } from "@/lib/billing/subscription-sync-shared";
import { isSaasPlanId } from "@/lib/billing/subscriptions-shared";
import { withServiceDb } from "@/lib/db";
import { householdBilling } from "@/lib/db/entitlements-schema";
import type { PlanId } from "@/lib/entitlements/catalog-shared";
import { parsePlanId } from "@/lib/entitlements/household";

export type SaasBillingRow = {
  planId: PlanId;
  billingMode: string;
  compedUntil: Date | null;
  compedNote: string | null;
  signupTrialUsedAt: Date | null;
  /**
   * Resolved account. Null only when the caller allowed an unset mode.
   * Stripe id columns stay unread in that case. Live is never assumed.
   */
  stripeAccountMode: StripeAccountMode | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  subscriptionStatus: string | null;
  currentPeriodEnd: Date | null;
  paymentMethod: string | null;
  btcpayInvoiceId: string | null;
};

export async function loadSaasBillingRow(
  householdId: string,
  options?: { allowUnsetStripeMode?: boolean },
): Promise<SaasBillingRow | null> {
  const [row] = await withServiceDb(async (db) =>
    db
      .select({
        planId: householdBilling.planId,
        billingMode: householdBilling.billingMode,
        compedUntil: householdBilling.compedUntil,
        compedNote: householdBilling.compedNote,
        signupTrialUsedAt: householdBilling.signupTrialUsedAt,
        stripeCustomerId: householdBilling.stripeCustomerId,
        stripeSubscriptionId: householdBilling.stripeSubscriptionId,
        stripeCustomerIdSandbox: householdBilling.stripeCustomerIdSandbox,
        stripeSubscriptionIdSandbox:
          householdBilling.stripeSubscriptionIdSandbox,
        subscriptionStatus: householdBilling.subscriptionStatus,
        currentPeriodEnd: householdBilling.currentPeriodEnd,
        paymentMethod: householdBilling.paymentMethod,
        btcpayInvoiceId: householdBilling.btcpayInvoiceId,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, householdId))
      .limit(1),
  );

  if (!row || !isSaasPlanId(row.planId)) {
    return null;
  }

  let mode: StripeAccountMode | null;
  try {
    mode = await resolveStripeAccountMode();
  } catch (error) {
    if (
      !(
        options?.allowUnsetStripeMode &&
        error instanceof StripeModeNotConfiguredError
      )
    ) {
      throw error;
    }
    // Neither column is safe to read. Plan and status still come from the row.
    mode = null;
  }

  return {
    planId: parsePlanId(row.planId),
    billingMode: row.billingMode,
    compedUntil: row.compedUntil,
    compedNote: row.compedNote,
    signupTrialUsedAt: row.signupTrialUsedAt,
    stripeAccountMode: mode,
    stripeCustomerId: mode ? stripeIdForMode(row, mode, "customer") : null,
    stripeSubscriptionId: mode
      ? stripeIdForMode(row, mode, "subscription")
      : null,
    subscriptionStatus: row.subscriptionStatus,
    currentPeriodEnd: row.currentPeriodEnd,
    paymentMethod: row.paymentMethod,
    btcpayInvoiceId: row.btcpayInvoiceId,
  };
}

export function hasStripeActiveSubscription(
  billing: Pick<SaasBillingRow, "stripeSubscriptionId" | "subscriptionStatus">,
): boolean {
  return Boolean(
    billing.stripeSubscriptionId &&
      isActiveSubscriptionStatus(billing.subscriptionStatus),
  );
}

export function hasBtcpayActiveSubscription(
  billing: Pick<SaasBillingRow, "paymentMethod" | "subscriptionStatus">,
): boolean {
  return (
    billing.paymentMethod === "btcpay" &&
    isActiveSubscriptionStatus(billing.subscriptionStatus)
  );
}

export function householdHasActivePaidSubscription(
  billing: Pick<
    SaasBillingRow,
    "stripeSubscriptionId" | "subscriptionStatus" | "paymentMethod"
  >,
): boolean {
  return (
    hasStripeActiveSubscription(billing) || hasBtcpayActiveSubscription(billing)
  );
}
