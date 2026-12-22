/** Client-safe SaaS subscription types and plan comparison helpers. */

import type { PlanId } from "@captain/entitlements-shared/catalog-shared";
import { PLAN_CATALOG } from "@captain/entitlements-shared/plans-shared";
import {
  formatCompedUntilLabel,
  isCompedPlanActive,
} from "./comped-plan-shared";
import { planMarketingHighlightLines } from "./plan-highlights-shared";
import {
  formatSignupTrialUntilLabel,
  isSignupTrialActive,
  signupTrialDaysRemaining,
} from "./signup-trial-shared";

export const SAAS_SUBSCRIPTION_PLANS = [
  "saas_free",
  "saas_pro",
  "saas_family",
] as const;

export type SaasSubscriptionPlan = "saas_pro" | "saas_family";

/** Parse `?plan=` deep links from household billing surfaces. */
export function parseSaasHighlightPlanId(
  value: string | null | undefined,
): SaasSubscriptionPlan | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "family" || normalized === "saas_family") {
    return "saas_family";
  }
  if (
    normalized === "pro" ||
    normalized === "solo" ||
    normalized === "saas_pro"
  ) {
    return "saas_pro";
  }
  return null;
}

export type SaasPlanCard = {
  planId: PlanId;
  label: string;
  priceLabel: string;
  highlights: string[];
  isCurrent: boolean;
  canUpgrade: boolean;
  /** New subscription from Free — opens Stripe Checkout. */
  canCheckoutUpgrade: boolean;
  /** Active subscriber changing plan — in-app prorated update. */
  canInAppUpgrade: boolean;
  /** Active subscriber moving to a lower paid tier. */
  canInAppDowngrade: boolean;
  /**
   * Stripe Checkout trial days this card's checkout would apply (0 = charged
   * today). Solo-only and one per household — Familie is always 0.
   */
  trialDays: number;
  /**
   * Live billing offer has a yearly Stripe price id that is not the
   * monthly catalog price. Absent or false: do not show a yearly price.
   */
  yearlyPriceConfigured?: boolean;
  /**
   * EUR list amounts from the marketing /plans canon (minor units).
   * yearlyAmountMinor is null when this plan has no yearly Stripe price id.
   */
  monthlyAmountMinor?: number | null;
  yearlyAmountMinor?: number | null;
};

export type CompedBillingFlags = {
  isComped: boolean;
  compedUntil: string | null;
  compedUntilLabel: string | null;
  compedNote: string | null;
};

export type SaasNextPayment = {
  /** Minor units (cents). */
  amountMinor: number;
  /** ISO 4217, uppercase. */
  currency: string;
  /** ISO timestamp of the subscription item period end. */
  periodEnd: string;
};

/** Stripe subscription fields the next-payment card reads. No SDK type. */
export type StripeSubscriptionNextPaymentSource = {
  status?: string | null;
  cancel_at_period_end?: boolean | null;
  /** Unix seconds. A cancel inside the current period is not a renewal. */
  cancel_at?: number | null;
  items?: {
    data?: Array<{
      quantity?: number | null;
      current_period_end?: number | null;
      price?: {
        unit_amount?: number | null;
        currency?: string | null;
      } | null;
    } | null> | null;
  } | null;
};

const RENEWING_SUBSCRIPTION_STATUSES = new Set([
  "active",
  "trialing",
  "past_due",
]);

/**
 * Next charge from the first subscription item. Returns null unless the
 * subscription will renew and Stripe gave a positive unit amount, currency,
 * and item period end. Does not invent a card brand or a catalog price.
 */
export function nextPaymentFromStripeSubscription(
  subscription: StripeSubscriptionNextPaymentSource | null | undefined,
): SaasNextPayment | null {
  if (subscription == null || typeof subscription !== "object") return null;
  if (subscription.cancel_at_period_end) return null;
  if (!RENEWING_SUBSCRIPTION_STATUSES.has(subscription.status ?? "")) {
    return null;
  }
  const item = subscription.items?.data?.[0];
  if (!item?.price) return null;
  const periodEnd = item.current_period_end;
  if (
    typeof subscription.cancel_at === "number" &&
    typeof periodEnd === "number" &&
    subscription.cancel_at <= periodEnd
  ) {
    return null;
  }
  const unit = item.price.unit_amount;
  const quantity = item.quantity ?? 1;
  const currency = item.price.currency;
  if (typeof unit !== "number" || !Number.isInteger(unit) || unit <= 0) {
    return null;
  }
  if (!Number.isInteger(quantity) || quantity < 1) return null;
  const amountMinor = unit * quantity;
  if (!Number.isSafeInteger(amountMinor)) return null;
  if (typeof currency !== "string" || !/^[a-z]{3}$/i.test(currency)) {
    return null;
  }
  if (
    typeof periodEnd !== "number" ||
    !Number.isInteger(periodEnd) ||
    periodEnd <= 0
  ) {
    return null;
  }
  return {
    amountMinor,
    currency: currency.toUpperCase(),
    periodEnd: new Date(periodEnd * 1000).toISOString(),
  };
}

export type SaasBillingPanelSnapshot = {
  subscriptionsEnabled: boolean;
  stripeConfigured: boolean;
  /**
   * Active Stripe account. Null when neither the stored setting nor
   * STRIPE_ACCOUNT_MODE names live or sandbox. The entitlement plan still
   * renders. Stripe checkout and the portal stay closed. Omitted only when
   * an older payload did not carry the field.
   */
  stripeMode?: "live" | "sandbox" | null;
  /** BTCPay Greenfield configured (server-side env). */
  btcpayConfigured: boolean;
  /** Explicit trusted provider origin for hosted fallback, never credentials. */
  btcpayCheckoutOrigin?: string | null;
  isOwner: boolean;
  /** Household this panel bills. The payment snooze is scoped to it. */
  householdId: string;
  currentPlanId: PlanId;
  subscriptionStatus: string | null;
  /** Renewal date, or the end date when `cancelAtPeriodEnd` is true. */
  currentPeriodEnd: string | null;
  /** Customer cancelled (Stripe portal): ends at `currentPeriodEnd`. */
  cancelAtPeriodEnd?: boolean;
  /**
   * Stripe Checkout trial length for a new Solo subscription (0 = charge
   * immediately). The trial is Solo-only — per-plan values live on
   * `plans[].trialDays` (Familie is always 0).
   * Bitcoin invoices have no trial — they activate when the invoice settles.
   */
  trialDays: number;
  hasStripeCustomer: boolean;
  hasActiveSubscription: boolean;
  /** Current recurring card interval, read with the existing subscription lookup. */
  currentInterval?: "month" | "year" | null;
  /** Last successful payment rail: stripe | btcpay | null. */
  paymentMethod: "stripe" | "btcpay" | null;
  /** Latest pending/processing BTCPay invoice — resume after Back. */
  openBtcpayInvoiceId: string | null;
  isComped: boolean;
  compedUntil: string | null;
  compedUntilLabel: string | null;
  compedNote: string | null;
  /** Product Solo signup trial (not Stripe `trialing`). */
  isSignupTrial: boolean;
  signupTrialEndsAt: string | null;
  signupTrialEndsAtLabel: string | null;
  signupTrialDaysRemaining: number | null;
  /** Set once a household has received the signup trial — never grant again. */
  signupTrialConsumed: boolean;
  plans: SaasPlanCard[];
  /**
   * Invitee seated in someone else's Family household.
   * Checkout still uses the owned household; copy must not imply they purchased Family.
   */
  inheritedSeat?: {
    ownerName: string;
    role: "admin" | "member" | "viewer";
    householdName: string;
  } | null;
  /**
   * Next card charge when Stripe will renew. Null when the amount, date,
   * or renewal is unknown, or the subscription is set to cancel.
   */
  nextPayment: SaasNextPayment | null;
};

/** Invitees inherit Family features; they must not checkout Family as the subscriber. */
export function shouldHideInheritedFamilyCheckout(
  inheritedSeat: SaasBillingPanelSnapshot["inheritedSeat"] | null | undefined,
): boolean {
  return inheritedSeat != null;
}

export type SignupTrialBillingFlags = {
  isSignupTrial: boolean;
  signupTrialEndsAt: string | null;
  signupTrialEndsAtLabel: string | null;
  signupTrialDaysRemaining: number | null;
};

export function buildSignupTrialBillingFlags(input: {
  billingMode: string | null | undefined;
  trialEndsAt: string | Date | null;
  now?: Date;
  formatLocale?: string;
}): SignupTrialBillingFlags {
  const endsAtIso =
    input.trialEndsAt instanceof Date
      ? input.trialEndsAt.toISOString()
      : input.trialEndsAt;
  const isSignupTrial = isSignupTrialActive({
    billingMode: input.billingMode,
    until: endsAtIso,
    now: input.now,
  });
  return {
    isSignupTrial,
    signupTrialEndsAt: isSignupTrial ? endsAtIso : null,
    signupTrialEndsAtLabel: isSignupTrial
      ? formatSignupTrialUntilLabel(endsAtIso, input.formatLocale)
      : null,
    signupTrialDaysRemaining: isSignupTrial
      ? signupTrialDaysRemaining(endsAtIso, input.now)
      : null,
  };
}

export function buildCompedBillingFlags(input: {
  billingMode: string | null | undefined;
  compedUntil: string | Date | null;
  compedNote: string | null;
  now?: Date;
  /** Intl tag for the until label — month names follow language. */
  formatLocale?: string;
}): CompedBillingFlags {
  const compedUntilIso =
    input.compedUntil instanceof Date
      ? input.compedUntil.toISOString()
      : input.compedUntil;
  const isComped = isCompedPlanActive({
    billingMode: input.billingMode,
    compedUntil: compedUntilIso,
    now: input.now,
  });

  return {
    isComped,
    compedUntil: compedUntilIso,
    compedUntilLabel: formatCompedUntilLabel(
      compedUntilIso,
      input.formatLocale,
    ),
    compedNote: input.compedNote,
  };
}

const SAAS_PLAN_RANK: Record<(typeof SAAS_SUBSCRIPTION_PLANS)[number], number> =
  {
    saas_free: 0,
    saas_pro: 1,
    saas_family: 2,
  };

export function isSaasPlanId(
  planId: string | null | undefined,
): planId is (typeof SAAS_SUBSCRIPTION_PLANS)[number] {
  return (
    planId === "saas_free" || planId === "saas_pro" || planId === "saas_family"
  );
}

export function canUpgradeToPlan(
  currentPlanId: PlanId,
  targetPlan: SaasSubscriptionPlan,
): boolean {
  if (!isSaasPlanId(currentPlanId)) return false;
  return SAAS_PLAN_RANK[targetPlan] > SAAS_PLAN_RANK[currentPlanId];
}

/** True when moving to a lower paid tier (e.g. Family → Solo). */
export function isPlanDowngrade(
  currentPlanId: PlanId,
  targetPlan: SaasSubscriptionPlan,
): boolean {
  if (!isSaasPlanId(currentPlanId)) return false;
  return SAAS_PLAN_RANK[targetPlan] < SAAS_PLAN_RANK[currentPlanId];
}

/**
 * Usage-tab billing policy to show for the household's current state.
 * Card downgrades credit the next invoice — they do not refund the card.
 */
export const BILLING_USAGE_POLICY_KINDS = [
  "free",
  "comped",
  "signup_trial",
  "stripe_trial",
  "stripe_solo",
  "stripe_family",
  "btcpay_solo",
  "btcpay_family",
  "past_due",
  "canceled",
  "inactive",
] as const;

export type BillingUsagePolicyKind =
  (typeof BILLING_USAGE_POLICY_KINDS)[number];

/**
 * Quiet line above “Verträge hier kündigen”.
 * Paid Solo and Family, including the Solo signup trial, hear what Free keeps.
 * Only the owner of Family gets the smaller step onto Solo.
 */
export function billingCancellationStayOffer(input: {
  currentPlanId: PlanId;
  isOwner: boolean;
}): { showNote: boolean; offerSolo: boolean } {
  const paid =
    input.currentPlanId === "saas_pro" || input.currentPlanId === "saas_family";
  return {
    showNote: paid,
    offerSolo: input.isOwner && input.currentPlanId === "saas_family",
  };
}

export function resolveBillingUsagePolicyKind(input: {
  currentPlanId: PlanId;
  isComped?: boolean;
  isSignupTrial?: boolean;
  paymentMethod?: "stripe" | "btcpay" | null;
  subscriptionStatus?: string | null;
}): BillingUsagePolicyKind | null {
  if (input.isSignupTrial) return "signup_trial";
  if (input.isComped) return "comped";
  if (!isSaasPlanId(input.currentPlanId)) return null;
  if (input.currentPlanId === "saas_free") return "free";

  const status = input.subscriptionStatus?.trim() || null;
  if (status === "past_due") return "past_due";
  if (status === "canceled") return "canceled";
  if (
    status === "unpaid" ||
    status === "paused" ||
    status === "incomplete" ||
    status === "incomplete_expired"
  ) {
    return "inactive";
  }
  if (status === "trialing") return "stripe_trial";

  if (input.paymentMethod === "btcpay") {
    return input.currentPlanId === "saas_family"
      ? "btcpay_family"
      : "btcpay_solo";
  }

  return input.currentPlanId === "saas_family"
    ? "stripe_family"
    : "stripe_solo";
}

/** Period-end date label on the usage tab. */
export function billingPeriodDateKind(
  policyKind: BillingUsagePolicyKind | null,
): "renews" | "ends" {
  return policyKind === "canceled" || policyKind === "signup_trial"
    ? "ends"
    : "renews";
}

/**
 * In-app upgrade from a running Stripe trial (Solo → Familie) ends the trial
 * and charges the new plan from today (decision 1 Oct 2026). The free trial is
 * Solo-only, so it must not carry over to Familie. Downgrades keep the trial.
 */
export function shouldEndTrialOnPlanChange(input: {
  subscriptionStatus: string | null | undefined;
  currentPlanId: PlanId;
  targetPlan: SaasSubscriptionPlan;
}): boolean {
  if (input.subscriptionStatus?.trim() !== "trialing") return false;
  return canUpgradeToPlan(input.currentPlanId, input.targetPlan);
}

/** True when in-app “starts now” notes match what the switch will do. */
export function showPaidPlanChangeTimingNote(
  subscriptionStatus: string | null | undefined,
): boolean {
  const status = subscriptionStatus?.trim() || null;
  return status === null || status === "active" || status === "trialing";
}

/** Usage tab: failed-payment callout + portal CTA. */
export function showPaymentFailedCallout(
  subscriptionStatus: string | null | undefined,
): boolean {
  const status = subscriptionStatus?.trim() || null;
  return status === "past_due" || status === "unpaid";
}

/**
 * Whether a household may start Checkout / in-app plan change for `targetPlan`.
 * - Free → paid: upgrades only
 * - Active Stripe sub: switch between paid plans (upgrade or downgrade)
 * - Comped / signup trial (no sub): convert at same tier or higher
 */
export function canSelectPaidPlan(
  currentPlanId: PlanId,
  targetPlan: SaasSubscriptionPlan,
  options?: {
    isComped?: boolean;
    isSignupTrial?: boolean;
    hasActiveSubscription?: boolean;
  },
): boolean {
  if (!isSaasPlanId(currentPlanId)) return false;

  if (options?.hasActiveSubscription) {
    // Already on this paid plan — no-op.
    if (currentPlanId === targetPlan) return false;
    return true;
  }

  if (options?.isComped || options?.isSignupTrial) {
    return SAAS_PLAN_RANK[targetPlan] >= SAAS_PLAN_RANK[currentPlanId];
  }

  return canUpgradeToPlan(currentPlanId, targetPlan);
}

/** Customer-facing plan bullets — shared with household billing + public help. */
export function planMarketingHighlights(planId: PlanId): string[] {
  return planMarketingHighlightLines(planId);
}

export function buildSaasPlanCards(input: {
  currentPlanId: PlanId;
  subscriptionsEnabled: boolean;
  hasActiveSubscription?: boolean;
  subscriptionStatus?: string | null;
  isComped?: boolean;
  isSignupTrial?: boolean;
  priceLabels?: Partial<Record<SaasSubscriptionPlan, string>>;
  /** Checkout trial days per target plan (missing = 0). */
  trialDaysByPlan?: Partial<Record<SaasSubscriptionPlan, number>>;
  yearlyPriceConfiguredByPlan?: Partial<Record<SaasSubscriptionPlan, boolean>>;
  amountsByPlan?: Partial<
    Record<
      SaasSubscriptionPlan,
      {
        monthlyAmountMinor: number | null;
        yearlyAmountMinor: number | null;
      }
    >
  >;
}): SaasPlanCard[] {
  const freeLabel = "Free forever";
  const proLabel = input.priceLabels?.saas_pro ?? "Solo";
  const familyLabel = input.priceLabels?.saas_family ?? "Family";

  return SAAS_SUBSCRIPTION_PLANS.map((planId) => {
    const priceLabel =
      planId === "saas_free"
        ? freeLabel
        : planId === "saas_pro"
          ? proLabel
          : familyLabel;

    const isCurrent = planId === input.currentPlanId;
    const hasActiveSubscription = input.hasActiveSubscription ?? false;
    const canUpgrade =
      input.subscriptionsEnabled &&
      planId !== "saas_free" &&
      canSelectPaidPlan(input.currentPlanId, planId, {
        isComped: input.isComped,
        isSignupTrial: input.isSignupTrial,
        hasActiveSubscription,
      });
    // Comped conversion (no Stripe sub) uses Checkout; active/trialing subs change in-app.
    const canCheckoutUpgrade = canUpgrade && !hasActiveSubscription;
    const canInAppUpgrade =
      canUpgrade &&
      hasActiveSubscription &&
      showPaidPlanChangeTimingNote(input.subscriptionStatus);
    const canInAppDowngrade =
      canInAppUpgrade &&
      isPlanDowngrade(input.currentPlanId, planId as SaasSubscriptionPlan);

    return {
      planId,
      label: PLAN_CATALOG[planId].label,
      priceLabel,
      highlights: planMarketingHighlights(planId),
      isCurrent,
      canUpgrade,
      canCheckoutUpgrade,
      canInAppUpgrade,
      canInAppDowngrade,
      trialDays:
        planId === "saas_free"
          ? 0
          : Math.max(0, Math.trunc(input.trialDaysByPlan?.[planId] ?? 0) || 0),
      yearlyPriceConfigured:
        planId === "saas_pro" || planId === "saas_family"
          ? input.yearlyPriceConfiguredByPlan?.[planId] === true
          : false,
      monthlyAmountMinor:
        planId === "saas_pro" || planId === "saas_family"
          ? (input.amountsByPlan?.[planId]?.monthlyAmountMinor ?? null)
          : null,
      yearlyAmountMinor:
        planId === "saas_pro" || planId === "saas_family"
          ? (input.amountsByPlan?.[planId]?.yearlyAmountMinor ?? null)
          : null,
    };
  });
}

export type CheckoutSubscriptionDataTrialInput = {
  trial_period_days?: number;
};

/** Add whole calendar days to a `YYYY-MM-DD` value (UTC date arithmetic). */
export function addIsoCalendarDays(ymd: string, days: number): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match || !Number.isFinite(days)) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(date.getTime())) return null;
  date.setUTCDate(date.getUTCDate() + days);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * First paid charge after a new Stripe checkout trial.
 * In-app switches and Bitcoin invoices bill on access (no deferred trial).
 * Dual-rail `choose` is header-level — billed-from belongs on the Card rail.
 */
export function reviewCheckoutBilledFromYmd(input: {
  inApp: boolean;
  rail: "stripe" | "btcpay" | "choose";
  trialDays: number;
  accessStartsOn: string;
}): string | null {
  if (input.inApp || input.rail !== "stripe") return null;
  if (!(input.trialDays > 0)) return null;
  return addIsoCalendarDays(input.accessStartsOn, input.trialDays);
}

/** Guardrail — Checkout must pass the configured trial length in subscription_data. */
export function assertCheckoutSubscriptionTrialDays(
  expectedTrialDays: number,
  subscriptionData: CheckoutSubscriptionDataTrialInput,
): void {
  const actual = subscriptionData.trial_period_days;
  if (expectedTrialDays > 0) {
    if (actual !== expectedTrialDays) {
      throw new Error(
        `CHECKOUT_TRIAL_PERIOD_DAYS_MISMATCH: expected ${expectedTrialDays}, got ${actual ?? "none"}`,
      );
    }
    return;
  }
  if (actual !== undefined && actual > 0) {
    throw new Error(
      `CHECKOUT_TRIAL_PERIOD_DAYS_MISMATCH: expected no trial, got ${actual}`,
    );
  }
}

export type RetrievedCheckoutSessionTrialInput = {
  payment_method_collection?: string | null;
};

/**
 * Stripe does not echo subscription_data.trial_period_days on retrieve — validate
 * the no-card trial companion setting instead.
 */
export function assertRetrievedCheckoutSessionTrialConfig(
  session: RetrievedCheckoutSessionTrialInput,
  expectedTrialDays: number,
): void {
  if (expectedTrialDays <= 0) {
    if (session.payment_method_collection === "if_required") {
      throw new Error(
        "CHECKOUT_TRIAL_SESSION_MISMATCH: payment_method_collection is if_required but STRIPE_SAAS_TRIAL_DAYS is 0",
      );
    }
    return;
  }
  if (session.payment_method_collection !== "if_required") {
    throw new Error(
      `CHECKOUT_TRIAL_SESSION_MISMATCH: expected payment_method_collection if_required for ${expectedTrialDays}-day trial, got ${session.payment_method_collection ?? "none"}`,
    );
  }
}
