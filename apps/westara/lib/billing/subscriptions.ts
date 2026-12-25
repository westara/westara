import "server-only";

import {
  hasValidWithdrawalEarlyPerformanceConsent,
  isStripePaymentFailureError,
  WITHDRAWAL_CONSENT_METADATA,
  type WithdrawalEarlyPerformanceConsent,
  withdrawalConsentToStripeMetadata,
} from "@captain/billing-shared";
import { stripeCheckoutLegalSubmitMessage } from "@captain/marketing-shared";
import { listSharedPlanCards } from "@captain/marketing-shared/plan-card-shared";
import { eq } from "drizzle-orm";
import type Stripe from "stripe";
import {
  type BillingCheckoutSource,
  logBillingAnalytics,
} from "@/lib/billing/billing-analytics";
import {
  buildPaymentRailFlags,
  findLatestOpenBtcpayInvoiceId,
  paymentMethodFromBilling,
} from "@/lib/billing/btcpay-status";
import { checkoutHttpsOrigin } from "@/lib/billing/checkout-redirect-shared";
import { withCheckoutSessionDefaults } from "@/lib/billing/checkout-session-shared";
import {
  STRIPE_SUBSCRIPTION_TAX_OFF,
  saasCheckoutTaxParams,
} from "@/lib/billing/checkout-tax-shared";
import {
  computeCheckoutTrialDays,
  markHouseholdTrialUsed,
  stripeCustomerHadTrial,
  subscriptionHasPaymentMethod,
} from "@/lib/billing/checkout-trial";
import { getAppBaseUrl, getBtcpayBaseUrl } from "@/lib/billing/config";
import {
  founderMetadataForCheckout,
  resolveFounderAwareSubscriptionChange,
} from "@/lib/billing/founder-price-stripe";
import { resolveCheckoutPromotion } from "@/lib/billing/gtm-surface";
import {
  hasStripeActiveSubscription,
  householdHasActivePaidSubscription,
  loadSaasBillingRow,
} from "@/lib/billing/load-saas-billing-row";
import {
  assertSaaSSubscriptionsEnabled,
  assertStripeConfiguredForCheckout,
} from "@/lib/billing/mode";
import { loadStripeNextPayment } from "@/lib/billing/next-payment";
import {
  type BillingPortalSessionResult,
  openStripeBillingPortalSession,
  PortalSessionError,
} from "@/lib/billing/portal-session";
import { refuseDemoSubscription } from "@/lib/billing/refuse-demo-billing";
import { expireSignupTrialIfNeeded } from "@/lib/billing/signup-trial";
import {
  hasConsumedSignupTrial,
  stripeSubscriptionsIncludeTrial,
} from "@/lib/billing/signup-trial-shared";
import { getStripeClient } from "@/lib/billing/stripe-client";
import {
  buildStripeIdempotencyKey,
  ensureStripeCustomerForHousehold,
  rememberStripeCustomerId,
  stampSection19InvoiceFooter,
} from "@/lib/billing/stripe-customer";
import {
  type StripeAccountMode,
  withConsistentStripeAccountMode,
} from "@/lib/billing/stripe-mode";
import { isSandboxCheckoutEmailAllowed } from "@/lib/billing/stripe-mode-ids";
import { SubscriptionError } from "@/lib/billing/subscription-errors";
import { loadLiveSubscriptionCancelState } from "@/lib/billing/subscription-resume";
import { syncFromSubscription } from "@/lib/billing/subscription-sync";
import { isActiveSubscriptionStatus } from "@/lib/billing/subscription-sync-shared";
import {
  assertCheckoutSubscriptionTrialDays,
  assertRetrievedCheckoutSessionTrialConfig,
  buildCompedBillingFlags,
  buildSaasPlanCards,
  buildSignupTrialBillingFlags,
  canSelectPaidPlan,
  isPlanDowngrade,
  type SaasBillingPanelSnapshot,
  type SaasNextPayment,
  type SaasSubscriptionPlan,
  shouldEndTrialOnPlanChange,
} from "@/lib/billing/subscriptions-shared";
import {
  loadSaasBillingPlanAmounts,
  resolveSubscriptionCheckoutPrice,
} from "@/lib/billing/subscriptions-yearly-checkout";
import {
  normalizeTaxCountry,
  OSS_IP_COUNTRY_METADATA_KEY,
  section19InvoiceNote,
} from "@/lib/billing/tax-document-shared";
import { recordWithdrawalConsentAudit } from "@/lib/billing/withdrawal-consent-audit";
import { resolveCaptainDisplayName } from "@/lib/captain/profile/user-display";
import { getUserLocale } from "@/lib/captain/profile/user-settings";
import { withServiceDb } from "@/lib/db";
import { profiles } from "@/lib/db/auth-schema";
import { users } from "@/lib/db/schema";
import { getProductLegalHrefs } from "@/lib/deployment/auth-chrome-hrefs";
import {
  getHouseholdForDataScope,
  getPrimaryHouseholdForUser,
} from "@/lib/entitlements/household";
import { getPlanDefinition } from "@/lib/entitlements/plans-shared";
import { householdMembersFitLimit } from "@/lib/household/household-seats-shared";
import { countHouseholdMembers } from "@/lib/household/members";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";
import { resolveRequestLocale } from "@/lib/i18n/resolve-locale";
import { logger } from "@/lib/logger";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

export { SubscriptionError } from "@/lib/billing/subscription-errors";

function rethrowCheckoutTrialAssertion(error: unknown): never {
  if (error instanceof Error && error.message.startsWith("CHECKOUT_TRIAL_")) {
    const code = error.message.split(":")[0] ?? "CHECKOUT_TRIAL_MISMATCH";
    throw new SubscriptionError(code);
  }
  throw error;
}

function getSaasPriceDisplayLabels(
  locale: string,
): Partial<Record<SaasSubscriptionPlan, string>> {
  const cards = listSharedPlanCards(locale);
  const pro = cards.find((c) => c.planId === "saas_pro")?.priceFallback;
  const family = cards.find((c) => c.planId === "saas_family")?.priceFallback;
  return {
    saas_pro: pro || undefined,
    saas_family: family || undefined,
  };
}

async function loadUserEmail(userId: string): Promise<string | null> {
  const [row] = await withServiceDb(async (db) =>
    db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
  );
  return row?.email?.trim().toLowerCase() ?? null;
}

export async function getSaasBillingPanel(
  userId: string,
): Promise<SaasBillingPanelSnapshot | null> {
  const household = await getPrimaryHouseholdForUser(userId);
  if (!household) return null;

  await expireSignupTrialIfNeeded(household.id);
  const billing = await loadSaasBillingRow(household.id, {
    allowUnsetStripeMode: true,
  });
  if (!billing) return null;

  const shared = await getHouseholdForDataScope(userId);
  const inheritedSeat =
    shared && shared.ownerId !== userId && shared.role !== "owner"
      ? await (async () => {
          const [owner] = await withServiceDb(async (db) =>
            db
              .select({
                displayName: profiles.displayName,
                email: users.email,
              })
              .from(profiles)
              .innerJoin(users, eq(profiles.id, users.id))
              .where(eq(profiles.id, shared.ownerId))
              .limit(1),
          );
          const role =
            shared.role === "admin" || shared.role === "member"
              ? shared.role
              : ("viewer" as const);
          return {
            ownerName: owner ? resolveCaptainDisplayName(owner) : shared.name,
            role,
            householdName: shared.name,
          };
        })()
      : null;

  await ensurePlatformRuntimeSettingsLoaded();

  const rails = buildPaymentRailFlags();
  const stripeAccountMode = billing.stripeAccountMode;
  // Unset mode must not look configured just because a secret key exists.
  const stripeConfigured =
    stripeAccountMode === null ? false : rails.stripeConfigured;
  const currentPlanId = billing.planId;
  const { yearlyPriceConfiguredByPlan, amountsByPlan } =
    await loadSaasBillingPlanAmounts({
      stripeConfigured,
    });
  const formatLocale = formatLocaleForUiLocale(await resolveRequestLocale());
  const compedFlags = buildCompedBillingFlags({
    billingMode: billing.billingMode,
    compedUntil: billing.compedUntil,
    compedNote: billing.compedNote,
    formatLocale,
  });
  const signupTrialFlags = buildSignupTrialBillingFlags({
    billingMode: billing.billingMode,
    trialEndsAt: billing.compedUntil,
    formatLocale,
  });
  const paymentMethod = paymentMethodFromBilling(billing.paymentMethod);
  // Status is not mode-split. An active card subscription still shows as
  // current when we refuse to pick a live or sandbox id.
  const hasActiveSubscription =
    stripeAccountMode === null && paymentMethod === "stripe"
      ? isActiveSubscriptionStatus(billing.subscriptionStatus)
      : householdHasActivePaidSubscription(billing);
  const openBtcpayInvoiceId = await findLatestOpenBtcpayInvoiceId(household.id);
  let signupTrialConsumed = hasConsumedSignupTrial(billing.signupTrialUsedAt);
  // Same Stripe trial-history check Checkout runs, so the cards never promise
  // a trial Checkout will not apply. Only for unmarked households with a
  // Stripe customer and no live subscription (legacy / lapsed).
  let hadStripeTrial = false;
  if (
    !signupTrialConsumed &&
    !signupTrialFlags.isSignupTrial &&
    !hasActiveSubscription &&
    stripeAccountMode !== null &&
    billing.stripeCustomerId &&
    rails.subscriptionsEnabled &&
    stripeConfigured
  ) {
    try {
      hadStripeTrial = await stripeCustomerHadTrial(billing.stripeCustomerId);
      if (hadStripeTrial) {
        await markHouseholdTrialUsed(household.id, "stripe_trial_history");
        signupTrialConsumed = true;
      }
    } catch (error) {
      // Fail closed: show no trial rather than one Checkout may not grant.
      hadStripeTrial = true;
      logger.warn("billing.panel.trial_history_lookup_failed", {
        householdId: household.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  const trialDaysFor = (targetPlanId: SaasSubscriptionPlan) =>
    computeCheckoutTrialDays({
      targetPlanId,
      signupTrialUsedAt: billing.signupTrialUsedAt,
      isSignupTrialActive: signupTrialFlags.isSignupTrial,
      hadStripeTrial,
    });
  const trialDaysByPlan: Record<SaasSubscriptionPlan, number> = {
    saas_pro: trialDaysFor("saas_pro"),
    saas_family: trialDaysFor("saas_family"),
  };
  // Solo is the only plan with a checkout trial.
  const trialDays = trialDaysByPlan.saas_pro;
  // Pending portal cancel lives only in Stripe (no DB column) — read it live.
  const liveCancel =
    stripeAccountMode !== null &&
    stripeConfigured &&
    billing.stripeSubscriptionId &&
    hasStripeActiveSubscription(billing)
      ? await loadLiveSubscriptionCancelState(billing.stripeSubscriptionId)
      : null;
  let nextPayment: SaasNextPayment | null = null;
  if (
    !liveCancel?.cancelPending &&
    hasActiveSubscription &&
    paymentMethod === "stripe" &&
    stripeAccountMode !== null &&
    stripeConfigured &&
    billing.stripeSubscriptionId
  ) {
    // Reuse the Stripe subscription already retrieved above instead of making
    // a second identical sequential `stripe.subscriptions.retrieve()` call.
    nextPayment = liveCancel
      ? liveCancel.nextPayment
      : await loadStripeNextPayment(billing.stripeSubscriptionId);
  }

  return {
    subscriptionsEnabled: rails.subscriptionsEnabled,
    stripeConfigured,
    ...(stripeAccountMode !== undefined
      ? { stripeMode: stripeAccountMode }
      : {}),
    btcpayConfigured: rails.btcpayConfigured,
    btcpayCheckoutOrigin: rails.btcpayConfigured
      ? checkoutHttpsOrigin(getBtcpayBaseUrl())
      : null,
    isOwner: household.role === "owner",
    householdId: household.id,
    currentPlanId,
    subscriptionStatus: billing.subscriptionStatus,
    currentPeriodEnd:
      liveCancel?.periodEnd ?? billing.currentPeriodEnd?.toISOString() ?? null,
    cancelAtPeriodEnd: liveCancel?.cancelPending ?? false,
    trialDays,
    hasStripeCustomer: Boolean(billing.stripeCustomerId),
    hasActiveSubscription,
    currentInterval: hasActiveSubscription
      ? (liveCancel?.interval ?? null)
      : null,
    paymentMethod,
    nextPayment,
    openBtcpayInvoiceId,
    isComped: compedFlags.isComped,
    compedUntil: compedFlags.compedUntil,
    compedUntilLabel: compedFlags.compedUntilLabel,
    compedNote: compedFlags.compedNote,
    isSignupTrial: signupTrialFlags.isSignupTrial,
    signupTrialEndsAt: signupTrialFlags.signupTrialEndsAt,
    signupTrialEndsAtLabel: signupTrialFlags.signupTrialEndsAtLabel,
    signupTrialDaysRemaining: signupTrialFlags.signupTrialDaysRemaining,
    signupTrialConsumed,
    plans: buildSaasPlanCards({
      currentPlanId,
      subscriptionsEnabled: rails.subscriptionsEnabled,
      hasActiveSubscription,
      subscriptionStatus: billing.subscriptionStatus,
      isComped: compedFlags.isComped,
      isSignupTrial: signupTrialFlags.isSignupTrial,
      priceLabels: getSaasPriceDisplayLabels(await resolveRequestLocale()),
      trialDaysByPlan,
      yearlyPriceConfiguredByPlan,
      amountsByPlan,
    }),
    inheritedSeat,
  };
}

export type SubscriptionCheckoutResult =
  | { mode: "checkout"; url: string }
  | {
      mode: "upgraded";
      planId: SaasSubscriptionPlan;
      change: "upgraded" | "downgraded";
      /** A running Stripe trial ended and the new plan was charged today. */
      trialEnded: boolean;
    }
  | {
      /** Trial upgrade needs a card on file first — Stripe portal "add card". */
      mode: "payment_method_required";
      url: string;
    };

type SubscriptionCheckoutOptions = {
  source?: BillingCheckoutSource;
  offerSlug?: string | null;
  preferInterval?: "month" | "year";
  /** Customer-facing promo code (banner / deep link). */
  promoCode?: string | null;
  /** Stripe coupon id — applied as Checkout discount when set. */
  couponId?: string | null;
  /** § 356 Abs. 5 BGB dual consent (required for paid consumer checkout). */
  withdrawalConsent?: WithdrawalEarlyPerformanceConsent | null;
  /** ISO country from the Vercel header. Second OSS evidence beside the billing address. */
  ossIpCountry?: string | null;
};

export async function createSubscriptionCheckoutSession(
  userId: string,
  targetPlan: SaasSubscriptionPlan,
  options?: SubscriptionCheckoutOptions,
): Promise<SubscriptionCheckoutResult> {
  return withConsistentStripeAccountMode((mode) =>
    openSubscriptionCheckout(mode, userId, targetPlan, options),
  );
}

async function openSubscriptionCheckout(
  mode: StripeAccountMode,
  userId: string,
  targetPlan: SaasSubscriptionPlan,
  options?: SubscriptionCheckoutOptions,
): Promise<SubscriptionCheckoutResult> {
  await refuseDemoSubscription(userId);
  if (
    mode === "sandbox" &&
    !isSandboxCheckoutEmailAllowed(await loadUserEmail(userId))
  ) {
    throw new SubscriptionError("SANDBOX_CHECKOUT_NOT_ALLOWED");
  }
  assertSaaSSubscriptionsEnabled();
  assertStripeConfiguredForCheckout();

  if (!hasValidWithdrawalEarlyPerformanceConsent(options?.withdrawalConsent)) {
    throw new SubscriptionError("WITHDRAWAL_CONSENT_REQUIRED");
  }
  const withdrawalConsent =
    options?.withdrawalConsent as WithdrawalEarlyPerformanceConsent;
  const withdrawalMeta = withdrawalConsentToStripeMetadata(withdrawalConsent);
  const consentedAtIso =
    withdrawalMeta[WITHDRAWAL_CONSENT_METADATA.consentedAt] ??
    new Date().toISOString();

  const household = await getPrimaryHouseholdForUser(userId);
  if (household?.role !== "owner") {
    throw new SubscriptionError("OWNER_REQUIRED");
  }

  await expireSignupTrialIfNeeded(household.id);
  const billing = await loadSaasBillingRow(household.id);
  if (!billing) {
    throw new SubscriptionError("SAAS_HOUSEHOLD_REQUIRED");
  }

  // BTCPay-billed households renew / change plan on the Bitcoin rail.
  if (
    billing.paymentMethod === "btcpay" &&
    isActiveSubscriptionStatus(billing.subscriptionStatus) &&
    !billing.stripeSubscriptionId
  ) {
    throw new SubscriptionError("BTCPAY_PAYMENT_METHOD_REQUIRED");
  }

  const compedFlags = buildCompedBillingFlags({
    billingMode: billing.billingMode,
    compedUntil: billing.compedUntil,
    compedNote: billing.compedNote,
    formatLocale: formatLocaleForUiLocale(await resolveRequestLocale()),
  });

  const hasActiveSubscription = householdHasActivePaidSubscription(billing);

  // Comped may convert; active sub may upgrade or downgrade between paid plans.
  const signupTrialFlags = buildSignupTrialBillingFlags({
    billingMode: billing.billingMode,
    trialEndsAt: billing.compedUntil,
  });
  if (
    !canSelectPaidPlan(billing.planId, targetPlan, {
      isComped: compedFlags.isComped,
      isSignupTrial: signupTrialFlags.isSignupTrial,
      hasActiveSubscription,
    })
  ) {
    throw new SubscriptionError("INVALID_PLAN_CHANGE");
  }

  if (isPlanDowngrade(billing.planId, targetPlan)) {
    const memberCount = await countHouseholdMembers(household.id);
    const memberLimit =
      getPlanDefinition(targetPlan).quotas.max_household_members;
    if (!householdMembersFitLimit(memberCount, memberLimit)) {
      throw new SubscriptionError("PLAN_DOWNGRADE_MEMBERS_EXCEED");
    }
  }

  const stripe = getStripeClient();

  // Prefer DB subscription; also scan Stripe for orphans from double-checkout races.
  let activeSubscriptionId =
    hasActiveSubscription && billing.stripeSubscriptionId
      ? billing.stripeSubscriptionId
      : null;
  // Also the household's Stripe trial history (one trial per household).
  let customerSubscriptions: Stripe.Subscription[] = [];
  if (!activeSubscriptionId && billing.stripeCustomerId) {
    const listed = await stripe.subscriptions.list({
      customer: billing.stripeCustomerId,
      status: "all",
      limit: 100,
    });
    customerSubscriptions = listed.data;
    const live = listed.data.find((sub) =>
      isActiveSubscriptionStatus(sub.status),
    );
    if (live) {
      activeSubscriptionId = live.id;
    }
  }

  if (activeSubscriptionId) {
    const subscription =
      await stripe.subscriptions.retrieve(activeSubscriptionId);
    const liveStatus = subscription.status;
    if (liveStatus !== "active" && liveStatus !== "trialing") {
      throw new SubscriptionError("INVALID_PLAN_CHANGE");
    }
    const itemId = subscription.items.data[0]?.id;
    if (!itemId) {
      throw new SubscriptionError("SUBSCRIPTION_ITEM_MISSING");
    }

    // Founder price (AGB Ziffer 6 Abs. 3): a same-plan change keeps the
    // founder id; a plan change moves to the list price and ends it.
    const { priceId, metadata: founderMetadata } =
      await resolveFounderAwareSubscriptionChange({
        subscription,
        currentPlanId: billing.planId,
        targetPlan,
        preferInterval: options?.preferInterval,
      });

    // Solo trial → Familie: end the trial and charge Familie today (the free
    // trial is Solo-only). Stripe needs a card on file to charge off-session.
    const endTrial = shouldEndTrialOnPlanChange({
      subscriptionStatus: liveStatus,
      currentPlanId: billing.planId,
      targetPlan,
    });
    if (endTrial && !(await subscriptionHasPaymentMethod(subscription))) {
      const customerId =
        typeof subscription.customer === "string"
          ? subscription.customer
          : subscription.customer.id;
      const returnUrl = `${getAppBaseUrl()}/settings/billing?${new URLSearchParams(
        {
          plan: targetPlan === "saas_family" ? "family" : "solo",
          source: options?.source ?? "usage_tab",
        },
      ).toString()}`;
      try {
        const portal = await stripe.billingPortal.sessions.create({
          customer: customerId,
          return_url: returnUrl,
          flow_data: {
            type: "payment_method_update",
            after_completion: {
              type: "redirect",
              redirect: { return_url: returnUrl },
            },
          },
        });
        logger.info("billing.trial_upgrade.card_required", {
          householdId: household.id,
          planId: targetPlan,
        });
        return { mode: "payment_method_required", url: portal.url };
      } catch (error) {
        logger.warn("billing.trial_upgrade.portal_flow_failed", {
          householdId: household.id,
          error: error instanceof Error ? error.message : String(error),
        });
        throw new SubscriptionError("PAYMENT_METHOD_REQUIRED");
      }
    }

    const invoiceLocale = await getUserLocale(userId);
    const planChangeCustomerId =
      typeof subscription.customer === "string"
        ? subscription.customer
        : subscription.customer.id;
    await stampSection19InvoiceFooter(planChangeCustomerId, invoiceLocale);

    let updated: Stripe.Subscription;
    try {
      updated = await stripe.subscriptions.update(activeSubscriptionId, {
        items: [{ id: itemId, price: priceId }],
        ...STRIPE_SUBSCRIPTION_TAX_OFF,
        invoice_settings: { footer: section19InvoiceNote(invoiceLocale) },
        // trial_end=now starts the Family period today. Ending a trial with
        // create_prorations credits unused trial time (Stripe: a credit for
        // unused trial time plus a debit for the next period). The trial was
        // free, so every trialing switch sends none. Only Solo → Family ends
        // the trial and charges. A trialing downgrade keeps the trial and
        // does not credit it. A paid mid-cycle switch still prorates.
        // error_if_incomplete rejects the whole update if the charge fails,
        // so the household stays on its Solo trial.
        ...(endTrial ? { trial_end: "now" as const } : {}),
        proration_behavior:
          liveStatus === "trialing" ? "none" : "create_prorations",
        payment_behavior: "error_if_incomplete",
        metadata: {
          deployment: "saas",
          household_id: household.id,
          target_plan_id: targetPlan,
          // Keep § 356 dual-consent audit trail on in-app plan changes too.
          ...withdrawalMeta,
          ...founderMetadata,
        },
      });
    } catch (error) {
      if (endTrial && isStripePaymentFailureError(error)) {
        throw new SubscriptionError("UPGRADE_PAYMENT_FAILED");
      }
      throw error;
    }

    if (endTrial && updated.status === "trialing") {
      // Stripe still shows a trial. Do not write the new price onto the
      // household, or a retry no longer sees a Solo trial to end.
      logger.error("billing.trial_upgrade.still_trialing", {
        householdId: household.id,
        subscriptionId: updated.id,
      });
      throw new SubscriptionError("SUBSCRIPTION_TRIAL_NOT_ENDED");
    }

    const syncResult = await syncFromSubscription(updated);
    if (!syncResult.applied) {
      throw new SubscriptionError("SUBSCRIPTION_SYNC_FAILED");
    }

    await recordWithdrawalConsentAudit({
      userId,
      householdId: household.id,
      planId: targetPlan,
      paymentMethod: "stripe",
      source: options?.source,
      consent: withdrawalConsent,
      consentedAtIso,
      mode: "upgraded",
    });

    const downgraded = isPlanDowngrade(billing.planId, targetPlan);
    return {
      mode: "upgraded",
      planId: targetPlan,
      change: downgraded ? "downgraded" : "upgraded",
      trialEnded: endTrial,
    };
  }

  const resolvedPrice = await resolveSubscriptionCheckoutPrice(targetPlan, {
    offerSlug: options?.offerSlug,
    preferInterval: options?.preferInterval,
  });
  const priceId = resolvedPrice.priceId;
  const baseUrl = getAppBaseUrl();
  const email = await loadUserEmail(userId);
  if (mode === "sandbox" && !isSandboxCheckoutEmailAllowed(email)) {
    throw new SubscriptionError("SANDBOX_CHECKOUT_NOT_ALLOWED");
  }
  // Ops trial days — same source the billing panel reads.
  await ensurePlatformRuntimeSettingsLoaded();
  const hadStripeTrial = stripeSubscriptionsIncludeTrial(customerSubscriptions);
  if (hadStripeTrial && !hasConsumedSignupTrial(billing.signupTrialUsedAt)) {
    // Self-heal legacy rows so the panel stops offering a trial too.
    await markHouseholdTrialUsed(household.id, "stripe_trial_history");
  }
  const trialDays = computeCheckoutTrialDays({
    targetPlanId: targetPlan,
    signupTrialUsedAt: billing.signupTrialUsedAt,
    offerOverride: resolvedPrice.trialDaysOverride,
    isSignupTrialActive: signupTrialFlags.isSignupTrial,
    hadStripeTrial,
  });

  const checkoutSource = options?.source ?? "usage_tab";

  // First-party signup `?code=` — persist is v1; types trial_extend | percent_annual later.
  // Unmatched codes stay metadata + Stripe `allow_promotion_codes`.
  // Signup `ref` stays in signup_attributions only; it is not sent to Stripe (Legal L-53).
  const { loadSignupAttribution } = await import(
    "@/lib/captain/auth/signup-attribution"
  );
  const storedAttribution = await loadSignupAttribution(userId);
  const promoCode =
    options?.promoCode?.trim() || storedAttribution?.code || null;

  let promotion: {
    stripeCouponId: string | null;
    promoCode: string | null;
    campaignSlug: string | null;
  };
  try {
    promotion = await resolveCheckoutPromotion({
      offerSlug: options?.offerSlug ?? resolvedPrice.offerSlug,
      couponId: options?.couponId,
      promoCode,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "INVALID_CHECKOUT_COUPON") {
      throw new SubscriptionError("INVALID_CHECKOUT_COUPON");
    }
    throw error;
  }

  const founderMetadata = await founderMetadataForCheckout(targetPlan);
  const subscriptionData: Stripe.Checkout.SessionCreateParams.SubscriptionData =
    {
      metadata: {
        ...founderMetadata,
        deployment: "saas",
        household_id: household.id,
        target_plan_id: targetPlan,
        upgrade_source: checkoutSource,
        ...(resolvedPrice.offerSlug
          ? { offer_slug: resolvedPrice.offerSlug }
          : {}),
        ...(promotion.campaignSlug
          ? { campaign_slug: promotion.campaignSlug }
          : {}),
      },
    };
  if (trialDays > 0) {
    subscriptionData.trial_period_days = trialDays;
    subscriptionData.trial_settings = {
      end_behavior: { missing_payment_method: "cancel" },
    };
  }
  try {
    assertCheckoutSubscriptionTrialDays(trialDays, subscriptionData);
  } catch (error) {
    rethrowCheckoutTrialAssertion(error);
  }

  const ossIpCountry = normalizeTaxCountry(options?.ossIpCountry);
  const legalHrefs = getProductLegalHrefs();
  const userLocale = await getUserLocale(userId);
  // Checkout custom_text is DE for German, English §19 footnote for every other locale.
  const stripeLegalLocale = userLocale === "de" ? "de" : "en";
  const sessionParams: Stripe.Checkout.SessionCreateParams = {
    mode: "subscription",
    ...saasCheckoutTaxParams(),
    line_items: [{ price: priceId, quantity: 1 }],
    payment_method_collection: trialDays > 0 ? "if_required" : "always",
    success_url: `${baseUrl}/settings/billing?subscription=success`,
    cancel_url: `${baseUrl}/settings/billing?subscription=canceled`,
    locale: stripeLegalLocale,
    // Stripe: discounts and allow_promotion_codes are mutually exclusive.
    ...(promotion.stripeCouponId
      ? { discounts: [{ coupon: promotion.stripeCouponId }] }
      : { allow_promotion_codes: true }),
    // B2C legal notice on Checkout (terms, privacy, 14-day withdrawal, § 356 Abs. 5 BGB).
    custom_text: {
      submit: {
        message: stripeCheckoutLegalSubmitMessage(
          legalHrefs,
          stripeLegalLocale,
        ),
      },
    },
    metadata: {
      deployment: "saas",
      household_id: household.id,
      user_id: userId,
      target_plan_id: targetPlan,
      upgrade_source: checkoutSource,
      ...withdrawalMeta,
      ...(resolvedPrice.offerSlug
        ? { offer_slug: resolvedPrice.offerSlug }
        : {}),
      ...(promotion.promoCode ? { promo_code: promotion.promoCode } : {}),
      ...(promotion.stripeCouponId
        ? { stripe_coupon_id: promotion.stripeCouponId }
        : {}),
      ...(promotion.campaignSlug
        ? { campaign_slug: promotion.campaignSlug }
        : {}),
    },
    subscription_data: {
      ...subscriptionData,
      metadata: {
        ...subscriptionData.metadata,
        ...withdrawalMeta,
      },
    },
  };
  if (ossIpCountry) {
    sessionParams.metadata = {
      ...sessionParams.metadata,
      [OSS_IP_COUNTRY_METADATA_KEY]: ossIpCountry,
    };
    sessionParams.subscription_data = {
      ...sessionParams.subscription_data,
      metadata: {
        ...sessionParams.subscription_data?.metadata,
        [OSS_IP_COUNTRY_METADATA_KEY]: ossIpCountry,
      },
    };
  }

  logBillingAnalytics("billing.checkout_started", {
    userId,
    householdId: household.id,
    planId: targetPlan,
    source: checkoutSource,
  });

  sessionParams.customer =
    billing.stripeCustomerId ??
    (await ensureStripeCustomerForHousehold({
      householdId: household.id,
      userId,
      email,
    }));
  await stampSection19InvoiceFooter(sessionParams.customer, userLocale);

  const session = await stripe.checkout.sessions.create(
    withCheckoutSessionDefaults(sessionParams),
    {
      idempotencyKey: buildStripeIdempotencyKey(
        "saas-checkout",
        [household.id, targetPlan],
        withCheckoutSessionDefaults(sessionParams),
      ),
    },
  );

  if (!session.url) {
    throw new SubscriptionError("CHECKOUT_SESSION_FAILED");
  }

  try {
    const retrieved = await stripe.checkout.sessions.retrieve(session.id);
    assertRetrievedCheckoutSessionTrialConfig(retrieved, trialDays);
  } catch (error) {
    rethrowCheckoutTrialAssertion(error);
  }

  await recordWithdrawalConsentAudit({
    userId,
    householdId: household.id,
    planId: targetPlan,
    paymentMethod: "stripe",
    source: checkoutSource,
    consent: withdrawalConsent,
    consentedAtIso,
    stripeCheckoutSessionId: session.id,
    mode: "checkout",
  });

  return { mode: "checkout", url: session.url };
}

export async function createCustomerPortalSession(
  userId: string,
): Promise<{ url: string }> {
  return withConsistentStripeAccountMode((mode) =>
    openCustomerPortalSession(mode, userId),
  );
}

async function openCustomerPortalSession(
  mode: StripeAccountMode,
  userId: string,
): Promise<{ url: string }> {
  await refuseDemoSubscription(userId);
  assertSaaSSubscriptionsEnabled();

  const household = await getPrimaryHouseholdForUser(userId);
  if (household?.role !== "owner") {
    throw new SubscriptionError("OWNER_REQUIRED");
  }

  const billing = await loadSaasBillingRow(household.id);
  if (!billing) {
    throw new SubscriptionError("SAAS_HOUSEHOLD_REQUIRED");
  }

  if (!billing.stripeCustomerId) {
    throw new SubscriptionError("PORTAL_NO_CUSTOMER");
  }
  if (
    mode === "sandbox" &&
    !isSandboxCheckoutEmailAllowed(await loadUserEmail(userId))
  ) {
    throw new SubscriptionError("SANDBOX_CHECKOUT_NOT_ALLOWED");
  }

  const stripe = getStripeClient();
  const baseUrl = getAppBaseUrl();
  let opened: BillingPortalSessionResult;
  try {
    opened = await openStripeBillingPortalSession({
      stripe,
      customerId: billing.stripeCustomerId,
      subscriptionId: billing.stripeSubscriptionId,
      returnUrl: `${baseUrl}/settings/billing`,
    });
  } catch (error) {
    if (error instanceof PortalSessionError) {
      logger.warn("billing.portal.session_failed", {
        householdId: household.id,
        mode,
        code: error.code,
      });
    }
    throw error;
  }

  if (opened.customerId !== billing.stripeCustomerId) {
    await rememberStripeCustomerId({
      householdId: household.id,
      mode,
      customerId: opened.customerId,
    });
    logger.info("billing.portal.customer_repaired", {
      householdId: household.id,
      mode,
    });
  }

  return { url: opened.url };
}
