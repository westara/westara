/**
 * In-app / GTM catalog amounts from the marketing /plans canon.
 * Yearly is stamped only when that plan's yearly Stripe price id is configured.
 */

import { marketingPaidPlanAmounts } from "@captain/marketing-shared/plans-content-shared";

import {
  catalogCheckoutYearlyPriceId,
  type YearlyOfferPriceSource,
} from "@/lib/billing/in-app-plans-interval-shared";

export type SaasPlanCanonAmounts = {
  monthlyAmountMinor: number | null;
  yearlyAmountMinor: number | null;
  yearlyPriceConfigured: boolean;
};

export function saasPlanCanonAmounts(input: {
  planId: string;
  yearlyPriceConfigured: boolean;
}): SaasPlanCanonAmounts {
  const canon = marketingPaidPlanAmounts(input.planId);
  if (!canon) {
    return {
      monthlyAmountMinor: null,
      yearlyAmountMinor: null,
      yearlyPriceConfigured: false,
    };
  }
  return {
    monthlyAmountMinor: canon.monthlyMinor,
    yearlyAmountMinor: input.yearlyPriceConfigured ? canon.yearlyMinor : null,
    yearlyPriceConfigured: input.yearlyPriceConfigured,
  };
}

export function saasPlanCanonAmountsFromOffers(input: {
  planId: string;
  offers: readonly YearlyOfferPriceSource[];
  monthlyPriceId?: string | null;
}): SaasPlanCanonAmounts {
  const yearlyId =
    input.planId === "saas_pro" || input.planId === "saas_family"
      ? catalogCheckoutYearlyPriceId(
          input.planId,
          input.offers,
          input.monthlyPriceId,
        )
      : null;
  return saasPlanCanonAmounts({
    planId: input.planId,
    yearlyPriceConfigured: Boolean(yearlyId),
  });
}

export function stripeUnitAmountMismatchesCanon(input: {
  stripeAmountMinor: number | null | undefined;
  stripeCurrency: string | null | undefined;
  canonAmountMinor: number;
  canonCurrency: string;
}): boolean {
  if (input.stripeAmountMinor == null) return false;
  const currency = input.stripeCurrency?.trim().toUpperCase() ?? "";
  if (!currency) return false;
  return (
    input.stripeAmountMinor !== input.canonAmountMinor ||
    currency !== input.canonCurrency.toUpperCase()
  );
}
