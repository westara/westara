/** Client-safe product signup trial — Solo for N days, then Kostenlos. */

import type { PlanId } from "@captain/entitlements-shared/catalog-shared";

export const SIGNUP_TRIAL_PLAN_ID = "saas_pro" as const;
export const SIGNUP_TRIAL_BILLING_MODE = "trial" as const;
export const SIGNUP_TRIAL_NOTE = "signup_trial";
/** Product trial status — distinct from Stripe `trialing`. */
export const SIGNUP_TRIAL_SUBSCRIPTION_STATUS = "trial" as const;
export const SIGNUP_TRIAL_DEFAULT_DAYS = 34;

export type SignupTrialBillingMode = typeof SIGNUP_TRIAL_BILLING_MODE;

export type SaasHouseholdBillingBootstrap = {
  planId: "saas_free" | "saas_pro";
  billingMode: "subscription" | "trial";
  subscriptionStatus: typeof SIGNUP_TRIAL_SUBSCRIPTION_STATUS | null;
  compedUntil: Date | null;
  compedNote: string | null;
  signupTrialUsedAt: Date | null;
};

export function isSignupTrialBillingMode(
  billingMode: string | null | undefined,
): boolean {
  return billingMode === SIGNUP_TRIAL_BILLING_MODE;
}

export function isComplimentaryBillingMode(
  billingMode: string | null | undefined,
): boolean {
  return billingMode === "comped" || isSignupTrialBillingMode(billingMode);
}

export function isSignupTrialActive(input: {
  billingMode: string | null | undefined;
  until?: string | Date | null;
  now?: Date;
}): boolean {
  if (!isSignupTrialBillingMode(input.billingMode)) return false;
  if (!input.until) return true;
  const until =
    input.until instanceof Date ? input.until : new Date(input.until);
  if (Number.isNaN(until.getTime())) return true;
  const now = input.now ?? new Date();
  return until.getTime() > now.getTime();
}

/** Whole UTC calendar days from `from`. */
export function addUtcCalendarDays(from: Date, days: number): Date {
  const next = new Date(from.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export function signupTrialEndsAt(startedAt: Date, trialDays: number): Date {
  return addUtcCalendarDays(startedAt, trialDays);
}

/** Trial days and dates follow this calendar, whatever the server runs in. */
export const SIGNUP_TRIAL_TIME_ZONE = "Europe/Berlin";

/** Days before the end from which the in-app reminder shows (Day 27 of 34). */
export const SIGNUP_TRIAL_REMINDER_DAYS = 7;

const trialDayFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: SIGNUP_TRIAL_TIME_ZONE,
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

/** Berlin calendar day as a day count, so a DST change never shifts it. */
function berlinDayNumber(at: Date): number {
  const parts = trialDayFormatter.formatToParts(at);
  const read = (type: "year" | "month" | "day") =>
    Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(read("year"), read("month") - 1, read("day")) / 86_400_000;
}

/**
 * Berlin calendar days until `endsAt`: 34 on the signup day, 0 on the last
 * day and after it. Null when missing.
 */
export function signupTrialDaysRemaining(
  endsAt: Date | string | null | undefined,
  now: Date = new Date(),
): number | null {
  if (!endsAt) return null;
  const end = endsAt instanceof Date ? endsAt : new Date(endsAt);
  if (Number.isNaN(end.getTime())) return null;
  return Math.max(0, berlinDayNumber(end) - berlinDayNumber(now));
}

/** True in the last days of a running signup trial. Never paid or comped. */
export function isSignupTrialReminderDue(input: {
  billingMode: string | null | undefined;
  endsAt: Date | string | null | undefined;
  now?: Date;
}): boolean {
  const now = input.now ?? new Date();
  const days = signupTrialDaysRemaining(input.endsAt, now);
  return (
    days !== null &&
    days <= SIGNUP_TRIAL_REMINDER_DAYS &&
    isSignupTrialActive({
      billingMode: input.billingMode,
      until: input.endsAt,
      now,
    })
  );
}

export function formatSignupTrialUntilLabel(
  endsAt: string | Date | null | undefined,
  formatLocale = "en-DE",
): string | null {
  if (!endsAt) return null;
  const date = endsAt instanceof Date ? endsAt : new Date(endsAt);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(formatLocale, {
    dateStyle: "medium",
    timeZone: SIGNUP_TRIAL_TIME_ZONE,
  }).format(date);
}

/**
 * New SaaS household billing row.
 * `trialDays <= 0` → Kostenlos immediately (kill switch / Stripe trial off).
 * Existing rows are never rewritten (`onConflictDoNothing` at insert).
 */
export function buildSaasHouseholdBillingInsert(input: {
  trialDays: number;
  now?: Date;
}): SaasHouseholdBillingBootstrap {
  const now = input.now ?? new Date();
  const days = Number.isFinite(input.trialDays)
    ? Math.trunc(input.trialDays)
    : 0;
  if (days <= 0) {
    return {
      planId: "saas_free",
      billingMode: "subscription",
      subscriptionStatus: null,
      compedUntil: null,
      compedNote: null,
      signupTrialUsedAt: null,
    };
  }
  return {
    planId: SIGNUP_TRIAL_PLAN_ID,
    billingMode: SIGNUP_TRIAL_BILLING_MODE,
    subscriptionStatus: SIGNUP_TRIAL_SUBSCRIPTION_STATUS,
    compedUntil: signupTrialEndsAt(now, days),
    compedNote: SIGNUP_TRIAL_NOTE,
    signupTrialUsedAt: now,
  };
}

/**
 * Plans that may receive a Stripe Checkout trial. Explicit allowlist: the free
 * trial is Solo-only (decision 1 Oct 2026). Familie and any unknown plan id get
 * no checkout trial, whatever the Ops offer says.
 */
export const CHECKOUT_TRIAL_PLAN_IDS = [
  "saas_pro",
] as const satisfies readonly PlanId[];

export type CheckoutTrialPlanId = (typeof CHECKOUT_TRIAL_PLAN_IDS)[number];

export function isCheckoutTrialPlanId(
  planId: PlanId | string | null | undefined,
): planId is CheckoutTrialPlanId {
  return (CHECKOUT_TRIAL_PLAN_IDS as readonly string[]).includes(planId ?? "");
}

/**
 * Stripe Checkout trial length for a *new* paid subscription.
 * - Solo only (`targetPlanId` allowlist); Familie / unknown plans get 0.
 * - One trial per household: product signup trial active or consumed, or any
 *   earlier Stripe trial, gets 0. No stacking.
 * - Ops offer override applies only to an eligible Solo checkout.
 */
export function resolveCheckoutTrialDays(input: {
  targetPlanId: PlanId | string | null | undefined;
  configuredTrialDays: number;
  offerOverride?: number | null;
  isSignupTrialActive?: boolean;
  signupTrialConsumed?: boolean;
  /** Household already had a Stripe subscription with a trial. */
  hadStripeTrial?: boolean;
}): number {
  if (!isCheckoutTrialPlanId(input.targetPlanId)) return 0;
  if (
    input.isSignupTrialActive ||
    input.signupTrialConsumed ||
    input.hadStripeTrial
  ) {
    return 0;
  }
  if (input.offerOverride != null && Number.isFinite(input.offerOverride)) {
    return Math.max(0, Math.trunc(input.offerOverride));
  }
  const configured = Number.isFinite(input.configuredTrialDays)
    ? Math.trunc(input.configuredTrialDays)
    : 0;
  return Math.max(0, configured);
}

/** Minimal Stripe subscription shape for trial-history checks. */
export type StripeSubscriptionTrialFields = {
  trial_start?: number | null;
  trial_end?: number | null;
};

/** True when a Stripe subscription was created with a trial (any status). */
export function stripeSubscriptionHadTrial(
  subscription: StripeSubscriptionTrialFields | null | undefined,
): boolean {
  if (!subscription) return false;
  return subscription.trial_start != null || subscription.trial_end != null;
}

/** True when any of the customer's subscriptions (past or present) had a trial. */
export function stripeSubscriptionsIncludeTrial(
  subscriptions: readonly StripeSubscriptionTrialFields[],
): boolean {
  return subscriptions.some((sub) => stripeSubscriptionHadTrial(sub));
}

export function hasConsumedSignupTrial(
  signupTrialUsedAt: Date | string | null | undefined,
): boolean {
  if (!signupTrialUsedAt) return false;
  const at =
    signupTrialUsedAt instanceof Date
      ? signupTrialUsedAt
      : new Date(signupTrialUsedAt);
  return !Number.isNaN(at.getTime());
}

export function isSignupTrialPlanId(
  planId: PlanId | string | null | undefined,
): planId is typeof SIGNUP_TRIAL_PLAN_ID {
  return planId === SIGNUP_TRIAL_PLAN_ID;
}
