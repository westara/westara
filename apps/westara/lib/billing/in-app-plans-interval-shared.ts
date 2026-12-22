/**
 * In-app Plans tab: monthly / yearly toggle guard.
 *
 * Yearly prices come from the first live billing offer for that plan
 * (`billing_offers.stripePriceIdYearly`), the same pick as
 * `buildCatalog` → `checkoutPriceIds.yearly`. A missing id, or an id that
 * is the monthly catalog price, is not a yearly option. Checkout must
 * refuse instead of charging the monthly price.
 *
 * Display amounts are the marketing /plans canon, passed in on each
 * SaasPlanCard (`monthlyAmountMinor` / `yearlyAmountMinor`).
 */

import { floorYearlySavingsPercent } from "@captain/marketing-shared/plans-content-shared";

import {
  DEFAULT_CAPTAIN_LOCALE,
  formatLocaleForUiLocale,
  normalizeCaptainLocale,
  numberFormatLocale,
} from "@/lib/i18n/config";
import { formatMessage } from "@/lib/i18n/message-format";

export type InAppBillingInterval = "month" | "year";

export { floorYearlySavingsPercent };

export function inAppPlanHasYearlyAmounts<
  T extends {
    monthlyAmountMinor?: number | null;
    yearlyAmountMinor?: number | null;
  },
>(
  input: T,
): input is T & { monthlyAmountMinor: number; yearlyAmountMinor: number } {
  return (
    input.monthlyAmountMinor != null &&
    input.yearlyAmountMinor != null &&
    input.monthlyAmountMinor > 0 &&
    input.yearlyAmountMinor > 0
  );
}

function productMoneyLocale(uiLocale: string): string {
  const captain = normalizeCaptainLocale(uiLocale) ?? DEFAULT_CAPTAIN_LOCALE;
  return numberFormatLocale(formatLocaleForUiLocale(captain));
}

/** EUR for the product number locale. Whole amounts drop the cents. */
export function formatInAppEurAmount(amount: number, uiLocale: string): string {
  const rounded = Math.round(amount * 100) / 100;
  const whole = Number.isInteger(rounded);
  const formatted = new Intl.NumberFormat(productMoneyLocale(uiLocale), {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rounded);
  return formatted.replace(/[\u0020\u00A0\u202F\u2009\u2007]/g, "\u00A0");
}

export function formatInAppYearlyOfferCopy(input: {
  monthlyAmountMinor: number;
  yearlyAmountMinor: number;
  uiLocale: string;
  totalTemplate: string;
  equivalentTemplate: string;
  savingsTemplate: string;
}): { total: string; equivalent: string; savings: string; percent: number } {
  const percent = floorYearlySavingsPercent(
    input.monthlyAmountMinor,
    input.yearlyAmountMinor,
  );
  const yearlyEur = input.yearlyAmountMinor / 100;
  return {
    percent,
    total: formatMessage(input.totalTemplate, {
      amount: formatInAppEurAmount(yearlyEur, input.uiLocale),
    }),
    equivalent: formatMessage(input.equivalentTemplate, {
      amount: formatInAppEurAmount(yearlyEur / 12, input.uiLocale),
    }),
    savings: formatMessage(input.savingsTemplate, { percent }),
  };
}

export function inAppPlanYearlyLines(input: {
  monthlyAmountMinor?: number | null;
  yearlyAmountMinor?: number | null;
  uiLocale: string;
  totalTemplate: string;
  equivalentTemplate: string;
  savingsTemplate: string;
}): { total: string; equivalent: string; savings: string | null } {
  if (!inAppPlanHasYearlyAmounts(input)) {
    return { total: "", equivalent: "", savings: null };
  }
  const copy = formatInAppYearlyOfferCopy({
    monthlyAmountMinor: input.monthlyAmountMinor,
    yearlyAmountMinor: input.yearlyAmountMinor,
    uiLocale: input.uiLocale,
    totalTemplate: input.totalTemplate,
    equivalentTemplate: input.equivalentTemplate,
    savingsTemplate: input.savingsTemplate,
  });
  return {
    total: copy.total,
    equivalent: copy.equivalent,
    savings: copy.savings,
  };
}

export type YearlyOfferPriceSource = {
  planId: string;
  status: string;
  sortOrder?: number;
  stripePriceIdYearly: string | null;
};

export type InAppIntervalPlan = {
  planId: string;
  /** True only when `catalogCheckoutYearlyPriceId` returned an id. */
  yearlyPriceConfigured?: boolean;
  monthlyAmountMinor?: number | null;
  yearlyAmountMinor?: number | null;
};

const PAID_PLAN_IDS = new Set(["saas_pro", "saas_family"]);

export function catalogCheckoutYearlyPriceId(
  planId: "saas_pro" | "saas_family",
  offers: readonly YearlyOfferPriceSource[],
  monthlyPriceId?: string | null,
): string | null {
  const live = offers
    .filter((offer) => offer.planId === planId && offer.status === "live")
    .slice()
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const yearlyId = live[0]?.stripePriceIdYearly?.trim() ?? "";
  if (!yearlyId) return null;
  const monthlyId = monthlyPriceId?.trim() ?? "";
  // The yearly column must not be the monthly price id in disguise.
  if (monthlyId && yearlyId === monthlyId) return null;
  return yearlyId;
}

export function resolveYearlyCheckoutPriceId(
  yearlyPriceId: string | null | undefined,
):
  | { ok: true; priceId: string }
  | { ok: false; code: "YEARLY_PRICE_NOT_CONFIGURED" } {
  const priceId = yearlyPriceId?.trim() ?? "";
  if (!priceId) return { ok: false, code: "YEARLY_PRICE_NOT_CONFIGURED" };
  return { ok: true, priceId };
}

/** Hide the toggle when no paid plan can actually be charged yearly. */
export function inAppPlansIntervalToggleVisible(input: {
  stripeRailAvailable: boolean;
  plans: readonly InAppIntervalPlan[];
}): boolean {
  if (!input.stripeRailAvailable) return false;
  return input.plans.some(
    (plan) =>
      PAID_PLAN_IDS.has(plan.planId) &&
      plan.yearlyPriceConfigured === true &&
      inAppPlanHasYearlyAmounts(plan),
  );
}

export function inAppPlanYearlyReady(input: {
  yearlyConfigured: boolean;
  monthlyAmountMinor?: number | null;
  yearlyAmountMinor?: number | null;
}): boolean {
  return input.yearlyConfigured && inAppPlanHasYearlyAmounts(input);
}

export function inAppPlanShowsYearlyPrice(input: {
  planId: string;
  yearlyConfigured: boolean;
  selected: InAppBillingInterval;
  toggleVisible: boolean;
  monthlyAmountMinor?: number | null;
  yearlyAmountMinor?: number | null;
}): boolean {
  return (
    input.toggleVisible &&
    input.selected === "year" &&
    PAID_PLAN_IDS.has(input.planId) &&
    inAppPlanYearlyReady(input)
  );
}

/** Year selected, but this paid plan has no yearly price id or amount. */
export function inAppPlanYearlyBlocked(input: {
  planId: string;
  yearlyConfigured: boolean;
  selected: InAppBillingInterval;
  toggleVisible: boolean;
  monthlyAmountMinor?: number | null;
  yearlyAmountMinor?: number | null;
}): boolean {
  return (
    input.toggleVisible &&
    input.selected === "year" &&
    PAID_PLAN_IDS.has(input.planId) &&
    !inAppPlanYearlyReady(input)
  );
}

/**
 * Interval written on the checkout body.
 * Omitted when the toggle is hidden, so an existing subscription keeps
 * its interval. Year is sent only when that plan's yearly id is configured.
 */
export function inAppPlanDisplayedPrice(input: {
  planId: string;
  yearlyConfigured: boolean;
  selected: InAppBillingInterval;
  toggleVisible: boolean;
  monthlyPrice: string;
  yearlyTotal: string;
  yearlyEquivalent: string;
  yearlySavings: string | null;
  /** Period under a monthly hero. Yearly keeps its own caption. */
  monthlyCaption?: string | null;
  monthlyAmountMinor?: number | null;
  yearlyAmountMinor?: number | null;
}): {
  price: string;
  caption: string | null;
  savings: string | null;
  showYearly: boolean;
  yearlyBlocked: boolean;
} {
  const showYearly = inAppPlanShowsYearlyPrice(input);
  const yearlyBlocked = inAppPlanYearlyBlocked(input);
  if (showYearly) {
    return {
      price: input.yearlyTotal,
      caption: input.yearlyEquivalent,
      savings: input.yearlySavings,
      showYearly: true,
      yearlyBlocked: false,
    };
  }
  return {
    price: input.monthlyPrice,
    caption: input.monthlyCaption?.trim() || null,
    savings: null,
    showYearly: false,
    yearlyBlocked,
  };
}

/** Largest yearly saving among plans the toggle can actually charge. */
export function inAppMaxYearlySavingsPercent(
  plans: readonly InAppIntervalPlan[],
): number | null {
  let max: number | null = null;
  for (const plan of plans) {
    if (
      !PAID_PLAN_IDS.has(plan.planId) ||
      plan.yearlyPriceConfigured !== true
    ) {
      continue;
    }
    if (!inAppPlanHasYearlyAmounts(plan)) continue;
    const percent = floorYearlySavingsPercent(
      plan.monthlyAmountMinor,
      plan.yearlyAmountMinor,
    );
    if (percent <= 0) continue;
    max = max == null ? percent : Math.max(max, percent);
  }
  return max;
}

export function inAppCheckoutIntervalDecision(input: {
  toggleVisible: boolean;
  selected: InAppBillingInterval;
  planId: string;
  yearlyConfigured: boolean;
  monthlyAmountMinor?: number | null;
  yearlyAmountMinor?: number | null;
}): { interval?: InAppBillingInterval; blocked: boolean } {
  if (inAppPlanYearlyBlocked(input)) return { blocked: true };
  if (!input.toggleVisible) return { blocked: false };
  if (input.selected === "year" && PAID_PLAN_IDS.has(input.planId)) {
    return { interval: "year", blocked: false };
  }
  return { interval: "month", blocked: false };
}
