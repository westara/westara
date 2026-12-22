/**
 * Pure Tarif billing-panel decisions. Copy and fetch stay in the panel.
 */

import { getSharedPlanCardContent } from "@captain/marketing-shared/plan-card-shared";
import { resolveSaasPlanCardPriceLabel } from "@/lib/billing/plan-card-price-shared";
import {
  type BillingUsagePolicyKind,
  billingPeriodDateKind,
  isPlanDowngrade,
  reviewCheckoutBilledFromYmd,
  type SaasBillingPanelSnapshot,
  type SaasPlanCard,
  type SaasSubscriptionPlan,
  shouldEndTrialOnPlanChange,
  shouldHideInheritedFamilyCheckout,
  showPaidPlanChangeTimingNote,
} from "@/lib/billing/subscriptions-shared";
import {
  calendarDayYmdInTimeZone,
  DEFAULT_CAPTAIN_TIMEZONE,
} from "@/lib/captain/profile/timezone-shared";
import {
  isUnlimitedQuota,
  type PlanId,
} from "@/lib/entitlements/catalog-shared";

export type BillingPanelTab = "plans" | "usage";

export type CheckoutPaymentMethod = "stripe" | "btcpay";

/** Single commit surface before money leaves the app. */
export type SaasReviewCheckout = {
  plan: SaasSubscriptionPlan;
  /** Fixed rail, or choose when Stripe and BTCPay are both available. */
  rail: CheckoutPaymentMethod | "choose";
  inApp: boolean;
};

export type SaasReviewCheckoutSummary = {
  planLabel: string;
  price: string;
  body: string;
  headerStart: string;
  stripeStart: string;
  btcpayStart: string;
};

/** Help & Learn — upgrade / downgrade credits vs refund. */
export const BILLING_PLAN_CHANGES_HELP_HREF = "/help?item=pricing-plan-changes";
/** Help & Learn — Free / Solo / Family matrix. */
export const BILLING_COMPARE_PLANS_HELP_HREF = "/help?item=pricing-plans";

export function parseBillingPanelTab(value: string | null): BillingPanelTab {
  return value === "usage" ? "usage" : "plans";
}

/** Highlight deep-link keeps Tarife visible until the captain picks a tab. */
export function resolveBillingDisplayTab(input: {
  highlightPlanId: SaasSubscriptionPlan | null;
  tabUserOverride: boolean;
  activeTab: BillingPanelTab;
}): BillingPanelTab {
  return input.highlightPlanId && !input.tabUserOverride
    ? "plans"
    : input.activeTab;
}

export function billingPanelTabPath(
  search: string,
  tab: BillingPanelTab,
): string {
  const params = new URLSearchParams(search);
  if (tab === "plans") {
    params.delete("tab");
  } else {
    params.set("tab", tab);
  }
  const qs = params.toString();
  return qs ? `/settings/billing?${qs}` : "/settings/billing";
}

export function reviewCheckoutStartLine(input: {
  accessStartsOn: string;
  billedFrom: string | null;
  onPayment: boolean;
  formatDate: (ymd: string) => string;
  starts: (date: string) => string;
  startsThenBilled: (date: string, billedFrom: string) => string;
  startsOnPayment: (date: string) => string;
}): string {
  const date = input.formatDate(input.accessStartsOn);
  if (input.onPayment) return input.startsOnPayment(date);
  if (input.billedFrom) {
    return input.startsThenBilled(date, input.formatDate(input.billedFrom));
  }
  return input.starts(date);
}

export function usagePercent(used: number, limit: number): number {
  if (isUnlimitedQuota(limit) || limit <= 0) return 0;
  return Math.min(100, Math.round((used / limit) * 100));
}

/** Stripe checkout and the portal stay closed until a mode is named. */
export function billingStripeModeUnset(
  panel: Pick<SaasBillingPanelSnapshot, "stripeMode"> | null | undefined,
): boolean {
  return panel?.stripeMode === null;
}

function stripeRailOpen(
  panel: Pick<SaasBillingPanelSnapshot, "stripeConfigured" | "stripeMode">,
): boolean {
  return !billingStripeModeUnset(panel) && panel.stripeConfigured;
}

export function resolveCheckoutRails(
  panel: Pick<
    SaasBillingPanelSnapshot,
    | "hasActiveSubscription"
    | "paymentMethod"
    | "btcpayConfigured"
    | "stripeConfigured"
    | "stripeMode"
  > | null,
): { stripe: boolean; btcpay: boolean } {
  if (!panel) return { stripe: false, btcpay: false };
  if (panel.hasActiveSubscription && panel.paymentMethod === "stripe") {
    return { stripe: stripeRailOpen(panel), btcpay: false };
  }
  const btcpay = panel.btcpayConfigured && !billingStripeModeUnset(panel);
  if (panel.hasActiveSubscription && panel.paymentMethod === "btcpay") {
    return { stripe: false, btcpay };
  }
  return {
    stripe: stripeRailOpen(panel),
    btcpay,
  };
}

export type CheckoutErrorMessages = {
  subscriptionSyncFailed: string;
  upgradePaymentFailed: string;
  paymentMethodRequired: string;
  planDowngradeMembers: string;
  withdrawalConsentRequired: string;
  btcpayNotConfigured: string;
  btcpayAuthFailed: string;
  btcpayStripeActive: string;
  yearlyPriceNotConfigured: string;
  changePlan: string;
};

export function mapCheckoutErrorMessage(
  code: string | undefined,
  messages: CheckoutErrorMessages,
  localizeError: (code: string) => string,
): string {
  switch (code) {
    case "SUBSCRIPTION_SYNC_FAILED":
    case "SUBSCRIPTION_TRIAL_NOT_ENDED":
      return messages.subscriptionSyncFailed;
    case "YEARLY_PRICE_NOT_CONFIGURED":
      return messages.yearlyPriceNotConfigured;
    case "UPGRADE_PAYMENT_FAILED":
      return messages.upgradePaymentFailed;
    case "PAYMENT_METHOD_REQUIRED":
      return messages.paymentMethodRequired;
    case "PLAN_DOWNGRADE_MEMBERS_EXCEED":
      return messages.planDowngradeMembers;
    case "WITHDRAWAL_CONSENT_REQUIRED":
      return messages.withdrawalConsentRequired;
    case "BTCPAY_NOT_CONFIGURED":
    case "BTCPAY_AMOUNT_NOT_CONFIGURED":
    case "BTCPAY_CREATE_INVOICE_FAILED":
    case "BTCPAY_CHECKOUT_LINK_MISSING":
      return messages.btcpayNotConfigured;
    case "BTCPAY_AUTH_FAILED":
      return messages.btcpayAuthFailed;
    case "BTCPAY_STRIPE_SUBSCRIPTION_ACTIVE":
      return messages.btcpayStripeActive;
    default:
      return localizeError(code ?? messages.changePlan);
  }
}

export type StartUpgradeDecision =
  | { action: "ignore" }
  | { action: "confirm-downgrade" }
  | { action: "unavailable" }
  | { action: "review"; review: SaasReviewCheckout };

export function decideStartUpgrade(input: {
  plan: SaasSubscriptionPlan;
  inApp: boolean;
  confirmedDowngrade?: boolean;
  /** Plans toggle. Year never opens the Bitcoin rail. */
  interval?: "month" | "year";
  panel: Pick<
    SaasBillingPanelSnapshot,
    | "inheritedSeat"
    | "currentPlanId"
    | "hasActiveSubscription"
    | "paymentMethod"
    | "btcpayConfigured"
    | "stripeConfigured"
    | "stripeMode"
  > | null;
}): StartUpgradeDecision {
  const { plan, inApp, panel } = input;
  if (
    plan === "saas_family" &&
    shouldHideInheritedFamilyCheckout(panel?.inheritedSeat)
  ) {
    return { action: "ignore" };
  }
  if (
    inApp &&
    plan === "saas_pro" &&
    panel?.currentPlanId === "saas_family" &&
    !input.confirmedDowngrade
  ) {
    return { action: "confirm-downgrade" };
  }

  const rails = resolveCheckoutRails(panel);
  if (input.interval === "year" && !rails.stripe) {
    return { action: "unavailable" };
  }
  if (
    rails.stripe &&
    rails.btcpay &&
    input.interval !== "year" &&
    !(inApp && panel?.paymentMethod === "stripe")
  ) {
    return {
      action: "review",
      review: { plan, rail: "choose", inApp: false },
    };
  }
  if (inApp && rails.stripe && panel?.paymentMethod === "stripe") {
    return {
      action: "review",
      review: { plan, rail: "stripe", inApp: true },
    };
  }
  if (rails.btcpay && !rails.stripe) {
    return {
      action: "review",
      review: { plan, rail: "btcpay", inApp: false },
    };
  }
  if (rails.stripe) {
    return {
      action: "review",
      review: { plan, rail: "stripe", inApp },
    };
  }
  return { action: "unavailable" };
}

export function buildSaasCheckoutRequestBody(input: {
  plan: SaasSubscriptionPlan;
  paymentMethod: CheckoutPaymentMethod;
  requestEarlyPerformance: boolean;
  acknowledgeLossOfWithdrawal: boolean;
  checkoutSource: string | null;
  inApp: boolean;
  offerSlug: string | null;
  promoCode: string | null;
  /** Omitted unless the Plans toggle is choosing an interval on Stripe. */
  interval?: "month" | "year";
}): {
  plan: SaasSubscriptionPlan;
  paymentMethod: CheckoutPaymentMethod;
  requestEarlyPerformance: boolean;
  acknowledgeLossOfWithdrawal: boolean;
  source?: string;
  offer?: string;
  promo?: string;
  interval?: "month" | "year";
} {
  return {
    plan: input.plan,
    paymentMethod: input.paymentMethod,
    requestEarlyPerformance: input.requestEarlyPerformance,
    acknowledgeLossOfWithdrawal: input.acknowledgeLossOfWithdrawal,
    ...(input.checkoutSource?.trim()
      ? { source: input.checkoutSource.trim() }
      : {}),
    ...(input.paymentMethod === "stripe" &&
    !input.inApp &&
    input.offerSlug?.trim()
      ? { offer: input.offerSlug.trim() }
      : {}),
    ...(input.paymentMethod === "stripe" &&
    !input.inApp &&
    input.promoCode?.trim()
      ? { promo: input.promoCode.trim() }
      : {}),
    ...(input.paymentMethod === "stripe" &&
    (input.interval === "month" || input.interval === "year")
      ? { interval: input.interval }
      : {}),
  };
}

export function checkoutSuccessToastKind(input: {
  currentPlanId: PlanId | undefined;
  targetPlan: SaasSubscriptionPlan;
  trialEnded?: boolean;
}): "planChanged" | "planUpgradedTrialEnded" | "planUpgraded" {
  const downgraded = isPlanDowngrade(
    input.currentPlanId ?? "saas_free",
    input.targetPlan,
  );
  if (downgraded) return "planChanged";
  if (input.trialEnded) return "planUpgradedTrialEnded";
  return "planUpgraded";
}

export type PortalOpenErrorMessages = {
  portalNoCustomer: string;
  portalCustomerMissing: string;
  portalNotConfigured: string;
  portalUnavailable: string;
  tempUnavailable: string;
  openPortal: string;
};

const PORTAL_SETUP_CODES = new Set([
  "STRIPE_MODE_NOT_CONFIGURED",
  "STRIPE_MODE_KEYS_MISSING",
  "STRIPE_MODE_NOT_LOADED",
  "STRIPE_NOT_CONFIGURED",
]);

/**
 * Toast copy for the payment-details button.
 * Unknown codes, including INTERNAL, stay on the generic sentence.
 */
export function portalOpenErrorMessage(
  err: string | undefined,
  messages: PortalOpenErrorMessages,
): string {
  const code = err?.trim();
  if (!code) return messages.openPortal;
  switch (code) {
    case "PORTAL_NO_CUSTOMER":
      return messages.portalNoCustomer;
    case "PORTAL_CUSTOMER_MISSING":
      return messages.portalCustomerMissing;
    case "PORTAL_NOT_CONFIGURED":
      return messages.portalNotConfigured;
    case "PORTAL_UNAVAILABLE":
    case "SANDBOX_CHECKOUT_NOT_ALLOWED":
      return messages.portalUnavailable;
    default:
      return PORTAL_SETUP_CODES.has(code)
        ? messages.tempUnavailable
        : messages.openPortal;
  }
}

/** Failed `/api/billing/subscriptions` — when to replace the load error line. */
export function billingPanelLoadError(
  status: number,
  error: string,
  messages: { tempUnavailable: string; signIn: string },
): { apply: true; message: string | null } | { apply: false } {
  if (status >= 500 || status === 429) {
    return { apply: true, message: error || messages.tempUnavailable };
  }
  if (status === 401) {
    return { apply: true, message: messages.signIn };
  }
  if (status >= 400) {
    return { apply: true, message: null };
  }
  return { apply: false };
}

type ReviewCheckoutCopy = {
  planLabel: (plan: SaasSubscriptionPlan) => string;
  formatReviewDate: (ymd: string) => string;
  reviewStarts: (date: string) => string;
  reviewStartsThenBilled: (date: string, billedFrom: string) => string;
  reviewStartsOnPayment: (date: string) => string;
  reviewBody: (planLabel: string) => string;
  reviewBodySignupTrial: (planLabel: string) => string;
  reviewBodyInApp: (planLabel: string) => string;
  reviewBodyInAppDowngrade: (planLabel: string) => string;
  reviewBodyInAppEndsTrial: (planLabel: string) => string;
};

export function buildReviewCheckoutSummary(input: {
  review: SaasReviewCheckout;
  panel: SaasBillingPanelSnapshot;
  locale: string;
  accessStartsOn: string;
  copy: ReviewCheckoutCopy;
  /** Interval the Plans toggle is showing. Wins over the combined list price. */
  priceOverride?: string | null;
}): SaasReviewCheckoutSummary {
  const { review, panel, copy } = input;
  const planLabel =
    getSharedPlanCardContent(input.locale, review.plan)?.label ??
    copy.planLabel(review.plan);
  const card = panel.plans.find((item) => item.planId === review.plan);
  const marketing = getSharedPlanCardContent(input.locale, review.plan);
  const price =
    input.priceOverride?.trim() ||
    resolveSaasPlanCardPriceLabel(marketing?.priceFallback, card?.priceLabel) ||
    "—";
  const trialDays = panel.isSignupTrial ? 0 : (card?.trialDays ?? 0);
  const billedFromStripe = reviewCheckoutBilledFromYmd({
    inApp: review.inApp,
    rail: "stripe",
    trialDays,
    accessStartsOn: input.accessStartsOn,
  });
  const billedFromHeader = reviewCheckoutBilledFromYmd({
    inApp: review.inApp,
    rail: review.rail,
    trialDays,
    accessStartsOn: input.accessStartsOn,
  });
  const startCopy = {
    formatDate: copy.formatReviewDate,
    starts: copy.reviewStarts,
    startsThenBilled: copy.reviewStartsThenBilled,
    startsOnPayment: copy.reviewStartsOnPayment,
  };
  // In-app Solo trial → Familie ends the trial: no trial, charged today.
  const endsTrial =
    review.inApp &&
    shouldEndTrialOnPlanChange({
      subscriptionStatus: panel.subscriptionStatus,
      currentPlanId: panel.currentPlanId,
      targetPlan: review.plan,
    });
  let body =
    !review.inApp && panel.isSignupTrial
      ? copy.reviewBodySignupTrial(planLabel)
      : copy.reviewBody(planLabel);
  if (review.inApp) {
    body = isPlanDowngrade(panel.currentPlanId, review.plan)
      ? copy.reviewBodyInAppDowngrade(planLabel)
      : endsTrial
        ? copy.reviewBodyInAppEndsTrial(planLabel)
        : copy.reviewBodyInApp(planLabel);
  }
  return {
    planLabel,
    price,
    body,
    headerStart: reviewCheckoutStartLine({
      accessStartsOn: input.accessStartsOn,
      billedFrom: endsTrial ? input.accessStartsOn : billedFromHeader,
      onPayment: !review.inApp && review.rail === "btcpay",
      ...startCopy,
    }),
    stripeStart: reviewCheckoutStartLine({
      accessStartsOn: input.accessStartsOn,
      billedFrom: billedFromStripe,
      onPayment: false,
      ...startCopy,
    }),
    btcpayStart: reviewCheckoutStartLine({
      accessStartsOn: input.accessStartsOn,
      billedFrom: null,
      onPayment: true,
      ...startCopy,
    }),
  };
}

/** Today in the captain default zone — same clock the review sheet uses. */
export function reviewCheckoutAccessStartsOn(now: Date = new Date()): string {
  return calendarDayYmdInTimeZone(DEFAULT_CAPTAIN_TIMEZONE, now);
}

export type SaasPlanTimingNote =
  | "signup-trial-conversion"
  | "trial"
  | "bitcoin"
  | "downgrade"
  | "upgrade-ends-trial"
  | "upgrade"
  | "spacer";

export type SaasPlanIdleLabel =
  | "switch-pro"
  | "switch-family"
  | "keep-pro"
  | "upgrade-pro"
  | "upgrade-family";

export type SaasPlanTierCardModel = {
  marketing: ReturnType<typeof getSharedPlanCardContent>;
  localizedLabel: string;
  priceLabel: string;
  includes: string[];
  showRecommended: boolean;
  primaryCta: boolean;
  showUpgradeCta: boolean;
  featured: boolean;
  timingNote: SaasPlanTimingNote;
  busy: boolean;
  busyLabel: "switching" | "opening";
  idleLabel: SaasPlanIdleLabel;
};

export function buildSaasPlanTierCardModel(input: {
  planCard: SaasPlanCard;
  panel: Pick<
    SaasBillingPanelSnapshot,
    | "currentPlanId"
    | "isOwner"
    | "inheritedSeat"
    | "stripeConfigured"
    | "stripeMode"
    | "btcpayConfigured"
    | "hasActiveSubscription"
    | "paymentMethod"
    | "subscriptionStatus"
    | "isSignupTrial"
    | "signupTrialConsumed"
  >;
  locale: string;
  highlightPlanId: SaasSubscriptionPlan | null;
  checkoutPlan: SaasSubscriptionPlan | null;
  planLabel: (planId: PlanId) => string;
  planHighlights: (planId: PlanId) => string[];
}): SaasPlanTierCardModel {
  const { planCard, panel } = input;
  const hideFamilyCheckout = shouldHideInheritedFamilyCheckout(
    panel.inheritedSeat,
  );
  const rails = resolveCheckoutRails(panel);
  const marketing = getSharedPlanCardContent(input.locale, planCard.planId);
  const showRecommended =
    Boolean(marketing?.recommended) &&
    !planCard.isCurrent &&
    !(hideFamilyCheckout && planCard.planId === "saas_family") &&
    (panel.currentPlanId === "saas_free" ||
      input.highlightPlanId === planCard.planId);
  return {
    marketing,
    localizedLabel: marketing?.label ?? input.planLabel(planCard.planId),
    priceLabel: resolveSaasPlanCardPriceLabel(
      marketing?.priceFallback,
      planCard.priceLabel,
    ),
    includes: marketing?.includes ?? input.planHighlights(planCard.planId),
    showRecommended,
    primaryCta:
      showRecommended ||
      (planCard.planId === "saas_family" &&
        panel.currentPlanId === "saas_pro" &&
        !planCard.canInAppDowngrade &&
        !hideFamilyCheckout),
    showUpgradeCta:
      (rails.stripe || rails.btcpay) &&
      (planCard.canCheckoutUpgrade || planCard.canInAppUpgrade) &&
      panel.isOwner &&
      !(hideFamilyCheckout && planCard.planId === "saas_family"),
    featured:
      showRecommended ||
      (input.highlightPlanId === planCard.planId && !planCard.isCurrent),
    timingNote: planCardTimingNote(planCard, panel),
    busy: input.checkoutPlan === planCard.planId,
    busyLabel: planCard.canInAppUpgrade ? "switching" : "opening",
    idleLabel: planCardIdleLabel(planCard, panel),
  };
}

function planCardTimingNote(
  planCard: SaasPlanCard,
  panel: Pick<
    SaasBillingPanelSnapshot,
    | "stripeConfigured"
    | "stripeMode"
    | "paymentMethod"
    | "subscriptionStatus"
    | "currentPlanId"
    | "isSignupTrial"
  >,
): SaasPlanTimingNote {
  if (panel.isSignupTrial && planCard.canCheckoutUpgrade) {
    return "signup-trial-conversion";
  }
  if (
    planCard.canCheckoutUpgrade &&
    planCard.planId !== "saas_free" &&
    !billingStripeModeUnset(panel) &&
    panel.stripeConfigured &&
    panel.paymentMethod !== "btcpay" &&
    planCard.trialDays > 0
  ) {
    return "trial";
  }
  if (
    showPaidPlanChangeTimingNote(panel.subscriptionStatus) &&
    planCard.canInAppUpgrade &&
    panel.paymentMethod === "btcpay"
  ) {
    return "bitcoin";
  }
  if (
    showPaidPlanChangeTimingNote(panel.subscriptionStatus) &&
    planCard.canInAppDowngrade
  ) {
    return "downgrade";
  }
  if (
    showPaidPlanChangeTimingNote(panel.subscriptionStatus) &&
    planCard.canInAppUpgrade
  ) {
    return shouldEndTrialOnPlanChange({
      subscriptionStatus: panel.subscriptionStatus,
      currentPlanId: panel.currentPlanId,
      targetPlan: planCard.planId as SaasSubscriptionPlan,
    })
      ? "upgrade-ends-trial"
      : "upgrade";
  }
  return "spacer";
}

function planCardIdleLabel(
  planCard: Pick<SaasPlanCard, "planId" | "canInAppDowngrade">,
  panel: Pick<
    SaasBillingPanelSnapshot,
    "isSignupTrial" | "signupTrialConsumed"
  >,
): SaasPlanIdleLabel {
  if (planCard.canInAppDowngrade) {
    return planCard.planId === "saas_pro" ? "switch-pro" : "switch-family";
  }
  if (
    planCard.planId === "saas_pro" &&
    (panel.isSignupTrial || panel.signupTrialConsumed)
  ) {
    return "keep-pro";
  }
  if (planCard.planId === "saas_pro") return "upgrade-pro";
  return "upgrade-family";
}

export function aiQuotaNoteArgs(metric: {
  key: string;
  scope?: "household" | "user";
  resetsAt?: string;
  limit: number;
  used: number;
}): {
  scope: "household" | "user";
  remaining: number;
  resetsAt: string;
} | null {
  if (
    metric.key === "max_ai_messages_month" &&
    metric.scope &&
    metric.resetsAt &&
    metric.limit > 0
  ) {
    return {
      scope: metric.scope,
      remaining: Math.max(0, metric.limit - metric.used),
      resetsAt: metric.resetsAt,
    };
  }
  return null;
}

export function resolveUsagePolicyText(input: {
  usagePolicyKind: BillingUsagePolicyKind | null;
  signupTrialConsumed: boolean;
  signupTrialEndsAtLabel: string | null;
  compedUntilLabel: string | null;
  compedNote: string | null;
  currentPlanLabel: string | null;
  copy: {
    signupTrialDescription: (args: { untilLabel: string | null }) => string;
    compedDescription: (args: {
      planLabel: string;
      compedUntilLabel: string | null;
      compedNote: string | null;
    }) => string;
    fallbackPlanLabel: string;
    freeAfterTrial: string;
    free: string;
    usagePolicy: (
      kind: Exclude<BillingUsagePolicyKind, "free" | "comped" | "signup_trial">,
    ) => string;
  };
}): string | null {
  const kind = input.usagePolicyKind;
  if (kind === "signup_trial") {
    return input.copy.signupTrialDescription({
      untilLabel: input.signupTrialEndsAtLabel,
    });
  }
  if (kind === "comped") {
    return input.copy.compedDescription({
      planLabel: input.currentPlanLabel ?? input.copy.fallbackPlanLabel,
      compedUntilLabel: input.compedUntilLabel,
      compedNote: input.compedNote,
    });
  }
  if (kind === "free") {
    return input.signupTrialConsumed
      ? input.copy.freeAfterTrial
      : input.copy.free;
  }
  if (kind) return input.copy.usagePolicy(kind);
  return null;
}

export function billingUsagePeriodText(input: {
  isSignupTrial: boolean;
  signupTrialEndsAt: string | null;
  cancelPendingEnd: string | null;
  currentPeriodEnd: string | null;
  usagePolicyKind: BillingUsagePolicyKind | null;
  formatRenewalDate: (iso: string) => string;
  ends: (date: string) => string;
  endsOn: (date: string) => string;
  renews: (date: string) => string;
}): string | null {
  if (input.isSignupTrial && input.signupTrialEndsAt) {
    return input.ends(input.formatRenewalDate(input.signupTrialEndsAt));
  }
  if (input.cancelPendingEnd) return input.endsOn(input.cancelPendingEnd);
  if (input.currentPeriodEnd) {
    const formatted = input.formatRenewalDate(input.currentPeriodEnd);
    return billingPeriodDateKind(input.usagePolicyKind) === "ends"
      ? input.ends(formatted)
      : input.renews(formatted);
  }
  return null;
}

export function showFreeTrialNudge(
  panel: Pick<
    SaasBillingPanelSnapshot,
    | "isOwner"
    | "currentPlanId"
    | "isComped"
    | "isSignupTrial"
    | "stripeConfigured"
    | "stripeMode"
    | "trialDays"
  >,
): boolean {
  return (
    panel.isOwner &&
    panel.currentPlanId === "saas_free" &&
    !panel.isComped &&
    !panel.isSignupTrial &&
    !billingStripeModeUnset(panel) &&
    panel.stripeConfigured &&
    panel.trialDays > 0
  );
}

export function billingPortalDisabled(input: {
  isOwner: boolean;
  subscriptionsEnabled: boolean;
  stripeConfigured: boolean;
  stripeMode?: "live" | "sandbox" | null;
  isComped: boolean;
  isSignupTrial: boolean;
  portalLoading: boolean;
  busyPlan: boolean;
}): boolean {
  return (
    !input.isOwner ||
    !input.subscriptionsEnabled ||
    input.stripeMode === null ||
    !input.stripeConfigured ||
    input.isComped ||
    input.isSignupTrial ||
    input.portalLoading ||
    input.busyPlan
  );
}

export function billingPaymentRailKind(
  panel: Pick<
    SaasBillingPanelSnapshot,
    "hasActiveSubscription" | "paymentMethod"
  >,
): "stripe" | "btcpay" | null {
  if (
    panel.hasActiveSubscription &&
    (panel.paymentMethod === "stripe" || panel.paymentMethod === "btcpay")
  ) {
    return panel.paymentMethod;
  }
  return null;
}

export function billingPortalNoteKind(
  panel: Pick<
    SaasBillingPanelSnapshot,
    "isComped" | "isSignupTrial" | "paymentMethod" | "isOwner"
  >,
): "comped" | "bitcoin" | "owner-only" | null {
  if (panel.isComped || panel.isSignupTrial) return "comped";
  if (panel.paymentMethod === "btcpay") return "bitcoin";
  if (!panel.isOwner) return "owner-only";
  return null;
}

export function planBadgeIsMutedFree(
  panel: Pick<
    SaasBillingPanelSnapshot,
    "currentPlanId" | "isComped" | "isSignupTrial"
  >,
): boolean {
  return (
    panel.currentPlanId === "saas_free" &&
    !panel.isComped &&
    !panel.isSignupTrial
  );
}
