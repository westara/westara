import "server-only";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type Stripe from "stripe";

import {
  type BillingCheckoutSource,
  logBillingSubscriptionTransition,
  normalizeBillingCheckoutSource,
} from "@/lib/billing/billing-analytics";
import { markHouseholdTrialUsed } from "@/lib/billing/checkout-trial";
import { getSaasPriceIds } from "@/lib/billing/config";
import {
  firstPaidCycleStartSeconds,
  isProvableFirstPaidSaasInvoice,
  saasInvoiceFirstPaidAt,
  shouldStampFirstPaidAt,
} from "@/lib/billing/first-paid-at";
import { getLiveOffersAndCampaigns } from "@/lib/billing/gtm-surface";
import {
  isComplimentaryBillingMode,
  stripeSubscriptionHadTrial,
} from "@/lib/billing/signup-trial-shared";
import { getStripeClient, stripeIdMode } from "@/lib/billing/stripe-client";
import {
  isSandboxCheckoutEmailAllowed,
  stripeCustomerIdField,
  stripeIdForMode,
  stripeSubscriptionIdField,
} from "@/lib/billing/stripe-mode-ids";
import { stripeLivePriceAllowlistForMode } from "@/lib/billing/stripe-mode-shared";
import {
  isForeignSubscriptionDowngrade,
  isPaymentFailedSubscriptionStatus,
  isRetryableSubscriptionSyncSkip,
  isSaasBillingPlanId,
  isSovereignBillingPlanId,
  mergeSaasPriceIdMap,
  resolveHouseholdBillingLookup,
  resolveSaasPlanFromStripeSubscription,
  type SaasPriceIdMap,
  type SubscriptionSyncSkipReason,
  sandboxEventMayRewriteSharedEntitlement,
  shouldApplyStripePatchToCompedHousehold,
} from "@/lib/billing/subscription-sync-shared";
import { recordPaidStripeInvoiceSafe } from "@/lib/billing/tax-documents";
import {
  householdIdFromMetadata,
  stripeObjectId,
  targetPlanIdFromMetadata,
} from "@/lib/billing/webhook-routing-shared";
import {
  noteReferralFirstPayment,
  settleReferralRewardsForHousehold,
} from "@/lib/captain/referral/referral-reward-settle";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { households } from "@/lib/db/domain-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { notDemoHouseholdSql } from "@/lib/demo/not-demo-tenant-sql";
import type { PlanId } from "@/lib/entitlements/catalog-shared";
import { parsePlanId } from "@/lib/entitlements/household";
import { revalidateEntitlementsForHousehold } from "@/lib/entitlements/invalidate-entitlements-cache";
import { logger } from "@/lib/logger";

/**
 * Env defaults, then the live price allowlist (live mode only), then offer
 * price IDs. Env stays the primary match inside `planIdFromStripePriceId`.
 */
async function loadSaasPriceIdMapForSync(): Promise<SaasPriceIdMap> {
  const base = getSaasPriceIds();
  const allowlist = stripeLivePriceAllowlistForMode(stripeIdMode());
  try {
    const { offers } = await getLiveOffersAndCampaigns();
    const offerPrices: Array<{
      priceId: string | null;
      planId: "saas_pro" | "saas_family";
    }> = [];
    for (const offer of offers) {
      if (offer.planId !== "saas_pro" && offer.planId !== "saas_family") {
        continue;
      }
      offerPrices.push({
        priceId: offer.stripePriceIdMonthly,
        planId: offer.planId,
      });
      offerPrices.push({
        priceId: offer.stripePriceIdYearly,
        planId: offer.planId,
      });
    }
    return mergeSaasPriceIdMap(base, [...allowlist, ...offerPrices]);
  } catch {
    return mergeSaasPriceIdMap(base, allowlist);
  }
}

export type SubscriptionBillingPatch = {
  householdId: string;
  planId: PlanId;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  subscriptionStatus?: string | null;
  currentPeriodEnd?: Date | null;
  /** Last successful payment rail. */
  paymentMethod?: "stripe" | "btcpay" | null;
  btcpayInvoiceId?: string | null;
  upgradeSource?: BillingCheckoutSource;
};

export type SubscriptionSyncResult = {
  applied: boolean;
  /** Present when applied is false — drives webhook retry vs ack. */
  skipReason?: SubscriptionSyncSkipReason;
  householdId?: string;
  planId?: PlanId;
  message?: string;
  /** Live subscription retrieved during sync — reuse instead of re-fetching. */
  subscription?: Stripe.Subscription;
};

export type ApplySubscriptionBillingResult = {
  applied: boolean;
  skipReason?: SubscriptionSyncSkipReason;
};

/** Throws when skip is retryable so webhook idempotency releases the claim. */
export function assertSaasSyncApplied(
  result: SubscriptionSyncResult,
  context: { eventType?: string; detail?: string },
): void {
  if (result.applied) return;
  if (!isRetryableSubscriptionSyncSkip(result.skipReason, context.eventType)) {
    return;
  }
  const suffix = context.detail ? ` ${context.detail}` : "";
  throw new Error(
    `STRIPE_SYNC_RETRYABLE:${result.skipReason}${context.eventType ? `:${context.eventType}` : ""}${suffix}`,
  );
}

export const SUBSCRIPTION_SYNC_SUCCESS_MESSAGE =
  "Subscription synced — entitlements are now active.";

function subscriptionPeriodEnd(subscription: Stripe.Subscription): Date | null {
  const end = subscription.items.data[0]?.current_period_end;
  if (!end) return null;
  return new Date(end * 1000);
}

/**
 * One trial per household: a Stripe subscription with a trial marks the
 * household as having used its trial (`signup_trial_used_at`, fill-only).
 * Runs regardless of the billing patch outcome — the trial was granted either
 * way. Idempotent, so webhook retries are safe.
 */
async function markTrialUsedIfSubscriptionTrialed(
  householdId: string,
  subscription: Pick<Stripe.Subscription, "trial_start" | "trial_end">,
): Promise<void> {
  if (!stripeSubscriptionHadTrial(subscription)) return;
  await markHouseholdTrialUsed(householdId, "stripe_checkout_trial");
}

function primaryPriceId(subscription: Stripe.Subscription): string | null {
  return subscription.items.data[0]?.price?.id ?? null;
}

async function householdOwnerEmail(
  householdId: string,
): Promise<string | null> {
  const [row] = await withServiceDb(async (db) =>
    db
      .select({ email: users.email })
      .from(households)
      .innerJoin(users, eq(users.id, households.ownerId))
      .where(eq(households.id, householdId))
      .limit(1),
  );
  return row?.email ?? null;
}

/** Live events always apply. Sandbox events apply only for test accounts. */
export async function sandboxBillingMayApply(
  householdId: string,
): Promise<boolean> {
  if (stripeIdMode() !== "sandbox") return true;
  return isSandboxCheckoutEmailAllowed(await householdOwnerEmail(householdId));
}

async function lookupBillingRowByStripeSubscriptionId(
  subscriptionId: string,
): Promise<{ householdId: string; planId: string } | null> {
  const column = householdBilling[stripeSubscriptionIdField(stripeIdMode())];
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({
        householdId: householdBilling.householdId,
        planId: householdBilling.planId,
      })
      .from(householdBilling)
      .where(eq(column, subscriptionId))
      .limit(1);
    return row ?? null;
  });
}

async function lookupBillingRowByStripeCustomerId(
  customerId: string,
): Promise<{ householdId: string; planId: string } | null> {
  const column = householdBilling[stripeCustomerIdField(stripeIdMode())];
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({
        householdId: householdBilling.householdId,
        planId: householdBilling.planId,
      })
      .from(householdBilling)
      .where(eq(column, customerId))
      .limit(1);
    return row ?? null;
  });
}

export async function findHouseholdBillingByStripeIds(input: {
  customerId?: string | null;
  subscriptionId?: string | null;
}): Promise<{ householdId: string; planId: string } | null> {
  const customerId = input.customerId?.trim() || null;
  const subscriptionId = input.subscriptionId?.trim() || null;
  if (!customerId && !subscriptionId) return null;

  const [subscriptionMatch, customerMatch] = await Promise.all([
    subscriptionId
      ? lookupBillingRowByStripeSubscriptionId(subscriptionId)
      : Promise.resolve(null),
    customerId
      ? lookupBillingRowByStripeCustomerId(customerId)
      : Promise.resolve(null),
  ]);

  const resolved = resolveHouseholdBillingLookup({
    subscriptionId,
    customerId,
    subscriptionMatch,
    customerMatch,
  });

  if (resolved.conflict) {
    logger.warn("stripe.billing.lookup_conflict", {
      subscriptionId,
      customerId,
      subscriptionHouseholdId: subscriptionMatch?.householdId,
      customerHouseholdId: customerMatch?.householdId,
    });
    return null;
  }

  return resolved.row;
}

/**
 * Idempotently sync SaaS subscription billing for a household.
 * Never mutates sovereign plan rows.
 */
export async function applySubscriptionBillingPatch(
  patch: SubscriptionBillingPatch,
): Promise<ApplySubscriptionBillingResult> {
  if (!isSaasBillingPlanId(patch.planId)) {
    return { applied: false, skipReason: "patch_rejected" };
  }

  const now = new Date();

  let wrote = false;
  const outcome = await withServiceDb(async (db) => {
    const [existing] = await db
      .select({
        planId: householdBilling.planId,
        billingMode: householdBilling.billingMode,
        stripeCustomerId: householdBilling.stripeCustomerId,
        stripeSubscriptionId: householdBilling.stripeSubscriptionId,
        stripeCustomerIdSandbox: householdBilling.stripeCustomerIdSandbox,
        stripeSubscriptionIdSandbox:
          householdBilling.stripeSubscriptionIdSandbox,
        subscriptionStatus: householdBilling.subscriptionStatus,
        currentPeriodEnd: householdBilling.currentPeriodEnd,
        paymentMethod: householdBilling.paymentMethod,
        btcpayInvoiceId: householdBilling.btcpayInvoiceId,
        isDemo: sql<boolean>`not (${notDemoHouseholdSql(sql`${householdBilling.householdId}`)})`,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, patch.householdId))
      .limit(1);

    if (!existing) {
      return {
        applied: false,
        skipReason: "household_not_found" as const,
      };
    }
    if (existing.isDemo) {
      return { applied: false, skipReason: "demo_tenant" as const };
    }
    if (!(await sandboxBillingMayApply(patch.householdId))) {
      logger.warn("stripe.billing.sandbox_household_ignored", {
        householdId: patch.householdId,
      });
      return { applied: false, skipReason: "sandbox_household" as const };
    }
    if (isSovereignBillingPlanId(existing.planId)) {
      return { applied: false, skipReason: "sovereign_row" as const };
    }
    if (!isSaasBillingPlanId(existing.planId)) {
      return { applied: false, skipReason: "not_saas_household" as const };
    }

    if (
      !shouldApplyStripePatchToCompedHousehold({
        billingMode: existing.billingMode,
        patchPlanId: patch.planId,
        patchSubscriptionStatus: patch.subscriptionStatus,
      })
    ) {
      return { applied: false, skipReason: "comped_protected" as const };
    }

    const mode = stripeIdMode();
    const storedCustomerId = stripeIdForMode(existing, mode, "customer");
    const storedSubscriptionId = stripeIdForMode(
      existing,
      mode,
      "subscription",
    );

    if (
      isForeignSubscriptionDowngrade({
        storedSubscriptionId,
        storedSubscriptionStatus: existing.subscriptionStatus,
        patchSubscriptionId: patch.stripeSubscriptionId,
        patchSubscriptionStatus: patch.subscriptionStatus,
      })
    ) {
      logger.warn("stripe.billing.foreign_subscription_ignored", {
        householdId: patch.householdId,
        storedSubscriptionId,
        storedSubscriptionStatus: existing.subscriptionStatus,
        eventSubscriptionId: patch.stripeSubscriptionId,
        eventSubscriptionStatus: patch.subscriptionStatus,
      });
      return { applied: false, skipReason: "foreign_subscription" as const };
    }

    if (
      !sandboxEventMayRewriteSharedEntitlement({
        mode,
        liveSubscriptionId: existing.stripeSubscriptionId,
        subscriptionStatus: existing.subscriptionStatus,
      })
    ) {
      const nextCustomerId =
        patch.stripeCustomerId ??
        stripeIdForMode(existing, "sandbox", "customer");
      const nextSubscriptionId =
        patch.stripeSubscriptionId ??
        stripeIdForMode(existing, "sandbox", "subscription");
      if (
        nextCustomerId === stripeIdForMode(existing, "sandbox", "customer") &&
        nextSubscriptionId ===
          stripeIdForMode(existing, "sandbox", "subscription")
      ) {
        return { applied: true as const };
      }
      await db
        .update(householdBilling)
        .set({
          [stripeCustomerIdField("sandbox")]: nextCustomerId,
          [stripeSubscriptionIdField("sandbox")]: nextSubscriptionId,
          updatedAt: now,
        })
        .where(eq(householdBilling.householdId, patch.householdId));
      return { applied: true as const };
    }

    const clearingComped = isComplimentaryBillingMode(existing.billingMode);

    const priorPlanId = parsePlanId(existing.planId);
    const priorStatus = existing.subscriptionStatus;
    const nextStatus =
      patch.subscriptionStatus ?? existing.subscriptionStatus ?? null;
    const nextCustomerId = patch.stripeCustomerId ?? storedCustomerId ?? null;
    const nextSubscriptionId =
      patch.stripeSubscriptionId ?? storedSubscriptionId ?? null;
    const nextPeriodEnd =
      patch.currentPeriodEnd ?? existing.currentPeriodEnd ?? null;
    const nextPaymentMethod =
      patch.paymentMethod !== undefined
        ? patch.paymentMethod
        : ((existing.paymentMethod as "stripe" | "btcpay" | null) ?? null);
    const nextBtcpayInvoiceId =
      patch.btcpayInvoiceId !== undefined
        ? patch.btcpayInvoiceId
        : (existing.btcpayInvoiceId ?? null);

    const planChanged = priorPlanId !== patch.planId;
    const statusChanged = priorStatus !== nextStatus;
    const customerChanged = storedCustomerId !== nextCustomerId;
    const subscriptionChanged = storedSubscriptionId !== nextSubscriptionId;
    const periodEndChanged =
      existing.currentPeriodEnd?.getTime() !== nextPeriodEnd?.getTime();
    const paymentMethodChanged = existing.paymentMethod !== nextPaymentMethod;
    const btcpayInvoiceChanged =
      existing.btcpayInvoiceId !== nextBtcpayInvoiceId;

    if (
      !planChanged &&
      !statusChanged &&
      !customerChanged &&
      !subscriptionChanged &&
      !periodEndChanged &&
      !paymentMethodChanged &&
      !btcpayInvoiceChanged &&
      !clearingComped
    ) {
      return { applied: true as const };
    }

    await db
      .update(householdBilling)
      .set({
        planId: patch.planId,
        billingMode: patch.planId === "saas_free" ? "none" : "subscription",
        [stripeCustomerIdField(mode)]: nextCustomerId,
        [stripeSubscriptionIdField(mode)]: nextSubscriptionId,
        subscriptionStatus: nextStatus,
        currentPeriodEnd: nextPeriodEnd,
        paymentMethod: nextPaymentMethod,
        btcpayInvoiceId: nextBtcpayInvoiceId,
        ...(clearingComped ? { compedUntil: null, compedNote: null } : {}),
        updatedAt: now,
      })
      .where(eq(householdBilling.householdId, patch.householdId));

    if (planChanged || statusChanged) {
      logBillingSubscriptionTransition({
        householdId: patch.householdId,
        priorPlanId,
        priorStatus,
        nextPlanId: patch.planId,
        nextStatus,
        upgradeSource: patch.upgradeSource,
      });
    }

    wrote = true;
    return { applied: true as const };
  });

  if (wrote) {
    await revalidateEntitlementsForHousehold(patch.householdId);
  }
  return outcome;
}

async function resolveHouseholdForSaasSync(input: {
  householdId?: string | null;
  customerId?: string | null;
  subscriptionId?: string | null;
}): Promise<{ householdId: string; planId: string } | null> {
  const householdId = input.householdId?.trim() || null;
  if (householdId) {
    const row = await withServiceDb(async (db) => {
      const [existing] = await db
        .select({
          householdId: householdBilling.householdId,
          planId: householdBilling.planId,
        })
        .from(householdBilling)
        .where(eq(householdBilling.householdId, householdId))
        .limit(1);
      return existing ?? null;
    });

    if (!row || isSovereignBillingPlanId(row.planId)) return null;
    return row;
  }

  const row = await findHouseholdBillingByStripeIds({
    customerId: input.customerId,
    subscriptionId: input.subscriptionId,
  });
  if (!row || isSovereignBillingPlanId(row.planId)) return null;
  return row;
}

export async function syncFromCheckoutSession(
  session: Stripe.Checkout.Session,
): Promise<SubscriptionSyncResult> {
  if (session.mode !== "subscription") {
    return { applied: false, skipReason: "wrong_mode" };
  }

  const metadataDeployment = session.metadata?.deployment;
  if (metadataDeployment && metadataDeployment !== "saas") {
    return { applied: false, skipReason: "wrong_mode" };
  }

  const householdId = householdIdFromMetadata(session.metadata);
  const customerId = stripeObjectId(session.customer);
  const subscriptionId = stripeObjectId(session.subscription);
  const targetPlan = targetPlanIdFromMetadata(session.metadata);

  const household = await resolveHouseholdForSaasSync({
    householdId,
    customerId,
    subscriptionId,
  });
  if (!household) {
    return { applied: false, skipReason: "household_not_found" };
  }

  const upgradeSource = normalizeBillingCheckoutSource(
    session.metadata?.upgrade_source,
  );

  if (!subscriptionId) {
    return { applied: false, skipReason: "missing_subscription" };
  }

  let subscription: Stripe.Subscription;
  try {
    subscription =
      await getStripeClient().subscriptions.retrieve(subscriptionId);
  } catch (error) {
    // Throw so webhook idempotency releases the claim and Stripe can retry.
    // Returning applied:false would permanently drop the upgrade on a transient API blip.
    logger.warn("stripe.checkout.subscription_retrieve_failed", {
      subscriptionId,
      householdId: household.householdId,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error instanceof Error
      ? error
      : new Error("STRIPE_CHECKOUT_SUBSCRIPTION_RETRIEVE_FAILED");
  }

  const prices = await loadSaasPriceIdMapForSync();
  // Status-aware: incomplete checkout must not write paid plan_id.
  const planId = resolveSaasPlanFromStripeSubscription({
    status: subscription.status,
    priceId: primaryPriceId(subscription),
    metadataTargetPlan: targetPlan,
    prices,
    previousPlanId: household.planId,
  });
  const subscriptionStatus = subscription.status;
  const currentPeriodEnd = subscriptionPeriodEnd(subscription);

  if (await sandboxBillingMayApply(household.householdId)) {
    await markTrialUsedIfSubscriptionTrialed(
      household.householdId,
      subscription,
    );
  }

  const patchResult = await applySubscriptionBillingPatch({
    householdId: household.householdId,
    planId: parsePlanId(planId),
    stripeCustomerId: customerId,
    stripeSubscriptionId: subscriptionId,
    subscriptionStatus,
    currentPeriodEnd,
    paymentMethod: "stripe",
    upgradeSource,
  });

  if (!patchResult.applied) {
    return {
      applied: false,
      skipReason: patchResult.skipReason ?? "patch_rejected",
      subscription,
    };
  }

  return {
    applied: true,
    householdId: household.householdId,
    planId,
    message: SUBSCRIPTION_SYNC_SUCCESS_MESSAGE,
    subscription,
  };
}

export async function syncFromSubscription(
  subscription: Stripe.Subscription,
): Promise<SubscriptionSyncResult> {
  const metadataDeployment = subscription.metadata?.deployment;
  if (metadataDeployment && metadataDeployment !== "saas") {
    return { applied: false, skipReason: "wrong_mode" };
  }

  const customerId = stripeObjectId(subscription.customer);
  const householdId = householdIdFromMetadata(subscription.metadata);
  const prices = await loadSaasPriceIdMapForSync();

  const household = await resolveHouseholdForSaasSync({
    householdId,
    customerId,
    subscriptionId: subscription.id,
  });
  if (!household) {
    return { applied: false, skipReason: "household_not_found" };
  }

  const planId = resolveSaasPlanFromStripeSubscription({
    status: subscription.status,
    priceId: primaryPriceId(subscription),
    metadataTargetPlan: targetPlanIdFromMetadata(subscription.metadata),
    prices,
    previousPlanId: household.planId,
  });

  const upgradeSource = normalizeBillingCheckoutSource(
    subscription.metadata?.upgrade_source,
  );

  if (await sandboxBillingMayApply(household.householdId)) {
    await markTrialUsedIfSubscriptionTrialed(
      household.householdId,
      subscription,
    );
  }

  const patchResult = await applySubscriptionBillingPatch({
    householdId: household.householdId,
    planId: parsePlanId(planId),
    stripeCustomerId: customerId,
    stripeSubscriptionId: subscription.id,
    subscriptionStatus: subscription.status,
    currentPeriodEnd: subscriptionPeriodEnd(subscription),
    paymentMethod: "stripe",
    upgradeSource,
  });

  if (!patchResult.applied) {
    return {
      applied: false,
      skipReason: patchResult.skipReason ?? "patch_rejected",
    };
  }

  return {
    applied: true,
    householdId: household.householdId,
    planId: parsePlanId(planId),
    message: SUBSCRIPTION_SYNC_SUCCESS_MESSAGE,
  };
}

function saasDeploymentFromInvoice(invoice: Stripe.Invoice): string | null {
  return (
    invoice.metadata?.deployment ??
    invoice.parent?.subscription_details?.metadata?.deployment ??
    null
  );
}

function invoiceSubscriptionId(invoice: Stripe.Invoice): string | null {
  return stripeObjectId(
    invoice.parent?.subscription_details?.subscription ?? null,
  );
}

function invoiceHouseholdIdFromMetadata(
  invoice: Stripe.Invoice,
): string | null {
  return (
    householdIdFromMetadata(invoice.metadata) ??
    householdIdFromMetadata(
      invoice.parent?.subscription_details?.metadata ?? null,
    )
  );
}

async function resolveHouseholdForInvoice(
  invoice: Stripe.Invoice,
): Promise<{ householdId: string; planId: string } | null> {
  return resolveHouseholdForSaasSync({
    householdId: invoiceHouseholdIdFromMetadata(invoice),
    customerId: stripeObjectId(invoice.customer),
    subscriptionId: invoiceSubscriptionId(invoice),
  });
}

export async function syncFromInvoicePaymentFailed(
  invoice: Stripe.Invoice,
): Promise<SubscriptionSyncResult> {
  const metadataDeployment = saasDeploymentFromInvoice(invoice);
  if (metadataDeployment && metadataDeployment !== "saas") {
    return { applied: false, skipReason: "wrong_mode" };
  }

  const customerId = stripeObjectId(invoice.customer);
  const subscriptionId = invoiceSubscriptionId(invoice);

  if (!subscriptionId) {
    // One-time / non-subscription invoices — nothing to mark past due.
    return { applied: false, skipReason: "wrong_mode" };
  }

  const household = await resolveHouseholdForInvoice(invoice);
  if (!household) {
    return { applied: false, skipReason: "household_not_found" };
  }
  if (!isSaasBillingPlanId(household.planId)) {
    return { applied: false, skipReason: "not_saas_household" };
  }

  let subscription: Stripe.Subscription;
  try {
    subscription =
      await getStripeClient().subscriptions.retrieve(subscriptionId);
  } catch (error) {
    logger.warn("stripe.invoice.subscription_retrieve_failed", {
      subscriptionId,
      invoiceId: invoice.id,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error instanceof Error
      ? error
      : new Error("STRIPE_INVOICE_SUBSCRIPTION_RETRIEVE_FAILED");
  }

  // Late delivery after a retry succeeded (or cancel) must not re-mark past due.
  if (!isPaymentFailedSubscriptionStatus(subscription.status)) {
    return { applied: false, skipReason: "stale_event" };
  }

  const patchResult = await applySubscriptionBillingPatch({
    householdId: household.householdId,
    planId: parsePlanId(household.planId),
    stripeCustomerId: customerId,
    stripeSubscriptionId: subscriptionId,
    subscriptionStatus: "past_due",
    currentPeriodEnd: null,
  });

  if (!patchResult.applied) {
    return {
      applied: false,
      skipReason: patchResult.skipReason ?? "patch_rejected",
    };
  }

  return {
    applied: true,
    householdId: household.householdId,
    planId: parsePlanId(household.planId),
    message: "Payment failed — subscription marked past due.",
  };
}

/**
 * Recover entitlements after a successful invoice (e.g. past_due → active)
 * when subscription.updated was missed. Loads the live subscription from Stripe.
 */
export async function syncFromInvoicePaid(
  invoice: Stripe.Invoice,
): Promise<SubscriptionSyncResult> {
  const metadataDeployment = saasDeploymentFromInvoice(invoice);
  if (metadataDeployment && metadataDeployment !== "saas") {
    return { applied: false, skipReason: "wrong_mode" };
  }

  const subscriptionId = invoiceSubscriptionId(invoice);
  if (!subscriptionId) {
    // One-time / non-subscription invoices — nothing to sync.
    return { applied: false, skipReason: "wrong_mode" };
  }

  let subscription: Stripe.Subscription;
  try {
    subscription =
      await getStripeClient().subscriptions.retrieve(subscriptionId);
  } catch (error) {
    logger.warn("stripe.invoice.subscription_retrieve_failed", {
      subscriptionId,
      invoiceId: invoice.id,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error instanceof Error
      ? error
      : new Error("STRIPE_INVOICE_SUBSCRIPTION_RETRIEVE_FAILED");
  }

  const result = await syncFromSubscription(subscription);
  if (result.applied && result.householdId) {
    await stampFirstSaasPayment(result.householdId, invoice, subscription);
    if ((invoice.amount_paid ?? 0) > 0) {
      await recordPaidStripeInvoiceSafe({
        householdId: result.householdId,
        invoice,
        ipCountry: subscription.metadata?.oss_ip_country ?? null,
      });
    }
  }
  return result;
}

function isSubscriptionInvoiceLine(line: Stripe.InvoiceLineItem): boolean {
  if (line.parent?.type === "subscription_item_details") return true;
  if (line.parent?.subscription_item_details != null) return true;
  if ("type" in line && (line as { type?: unknown }).type === "subscription") {
    return true;
  }
  return false;
}

function isProrationInvoiceLine(line: Stripe.InvoiceLineItem): boolean {
  return (
    line.parent?.subscription_item_details?.proration === true ||
    line.parent?.invoice_item_details?.proration === true
  );
}

/** Fill household_billing.first_paid_at once, from the first paid SaaS invoice. */
async function stampFirstSaasPayment(
  householdId: string,
  invoice: Stripe.Invoice,
  subscription: Pick<Stripe.Subscription, "trial_end">,
): Promise<void> {
  const lines = invoice.lines?.data ?? [];
  const cycleStartSeconds = firstPaidCycleStartSeconds({
    invoicePeriodStartSeconds: invoice.period_start,
    lines: lines.map((line) => ({
      subscriptionLine: isSubscriptionInvoiceLine(line),
      periodStartSeconds: line.period?.start,
      proration: isProrationInvoiceLine(line),
    })),
  });
  if (
    !isProvableFirstPaidSaasInvoice({
      billingReason: invoice.billing_reason,
      amountPaidCents: invoice.amount_paid,
      cycleStartSeconds,
      trialEndSeconds: subscription.trial_end,
    })
  ) {
    return;
  }

  const paidAt = saasInvoiceFirstPaidAt({
    amountPaidCents: invoice.amount_paid,
    paidAtSeconds: invoice.status_transitions?.paid_at ?? null,
    createdSeconds: invoice.created,
  });
  if (!paidAt) return;

  await withServiceDb(async (db) => {
    const [existing] = await db
      .select({
        planId: householdBilling.planId,
        firstPaidAt: householdBilling.firstPaidAt,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, householdId))
      .limit(1);
    if (
      !existing ||
      !shouldStampFirstPaidAt({
        existingFirstPaidAt: existing.firstPaidAt,
        planId: existing.planId,
        paidAt,
      })
    ) {
      return;
    }
    await db
      .update(householdBilling)
      .set({ firstPaidAt: paidAt })
      .where(
        and(
          eq(householdBilling.householdId, householdId),
          isNull(householdBilling.firstPaidAt),
          inArray(householdBilling.planId, ["saas_pro", "saas_family"]),
        ),
      );
  });

  try {
    await noteReferralFirstPayment(householdId, paidAt);
    await settleReferralRewardsForHousehold(householdId);
  } catch (error) {
    logger.warn("referral.reward_on_first_payment_failed", {
      householdId,
      message: error instanceof Error ? error.message : "failed",
    });
  }
}
