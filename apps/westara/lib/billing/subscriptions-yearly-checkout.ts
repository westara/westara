import "server-only";

import { after } from "next/server";

import { getSaasPriceIds } from "@/lib/billing/config";
import {
  getLiveOffersAndCampaigns,
  resolveCheckoutPriceFromOfferSlug,
} from "@/lib/billing/gtm-surface";
import { saasPlanCanonAmountsFromOffers } from "@/lib/billing/in-app-plan-amounts-shared";
import { resolveInAppPlanChangePrice } from "@/lib/billing/in-app-plan-price-shared";
import {
  catalogCheckoutYearlyPriceId,
  resolveYearlyCheckoutPriceId,
} from "@/lib/billing/in-app-plans-interval-shared";
import {
  STRIPE_CANON_PRICE_RETRIEVE_TIMEOUT_MS,
  warnIfStripePricesDivergeFromCanon,
} from "@/lib/billing/plan-canon-amount-check";
import { SubscriptionError } from "@/lib/billing/subscription-errors";
import type { SaasSubscriptionPlan } from "@/lib/billing/subscriptions-shared";

/**
 * Yearly checkout price and the billing-panel amount stamp.
 * Year charges the live yearly price id, never the monthly catalog price.
 * The canon check is read-only. It is scheduled with `after()` so the panel
 * does not wait on Stripe. Outside a request, the same check is capped at
 * one retrieve timeout and never throws.
 */

type CanonPriceRow = {
  planId: string;
  interval: "month" | "year";
  priceId: string | null | undefined;
};

async function runCanonCheckWithinBound(
  run: () => Promise<void>,
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      run(),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, STRIPE_CANON_PRICE_RETRIEVE_TIMEOUT_MS);
      }),
    ]);
  } catch {
    // Read-only check. A failed race must not fail the panel.
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function scheduleCanonAmountCheck(
  prices: readonly CanonPriceRow[],
): Promise<void> {
  const run = (): Promise<void> =>
    warnIfStripePricesDivergeFromCanon(prices).catch(() => undefined);

  try {
    after(run);
  } catch {
    await runCanonCheckWithinBound(run);
  }
}

type PlanAmountStamp = {
  monthlyAmountMinor: number | null;
  yearlyAmountMinor: number | null;
};

export async function loadSaasBillingPlanAmounts(input: {
  stripeConfigured: boolean;
}): Promise<{
  yearlyPriceConfiguredByPlan: Partial<Record<SaasSubscriptionPlan, boolean>>;
  amountsByPlan: Partial<Record<SaasSubscriptionPlan, PlanAmountStamp>>;
}> {
  const envPriceIds = getSaasPriceIds();
  let yearlyPriceConfiguredByPlan: Partial<
    Record<SaasSubscriptionPlan, boolean>
  > = {};
  let amountsByPlan: Partial<Record<SaasSubscriptionPlan, PlanAmountStamp>> = {
    saas_pro: saasPlanCanonAmountsFromOffers({
      planId: "saas_pro",
      offers: [],
      monthlyPriceId: envPriceIds.pro,
    }),
    saas_family: saasPlanCanonAmountsFromOffers({
      planId: "saas_family",
      offers: [],
      monthlyPriceId: envPriceIds.family,
    }),
  };
  let yearlyPriceIds: Partial<Record<SaasSubscriptionPlan, string | null>> = {};
  try {
    const { offers } = await getLiveOffersAndCampaigns();
    const pro = saasPlanCanonAmountsFromOffers({
      planId: "saas_pro",
      offers,
      monthlyPriceId: envPriceIds.pro,
    });
    const family = saasPlanCanonAmountsFromOffers({
      planId: "saas_family",
      offers,
      monthlyPriceId: envPriceIds.family,
    });
    yearlyPriceConfiguredByPlan = {
      saas_pro: pro.yearlyPriceConfigured,
      saas_family: family.yearlyPriceConfigured,
    };
    amountsByPlan = {
      saas_pro: {
        monthlyAmountMinor: pro.monthlyAmountMinor,
        yearlyAmountMinor: pro.yearlyAmountMinor,
      },
      saas_family: {
        monthlyAmountMinor: family.monthlyAmountMinor,
        yearlyAmountMinor: family.yearlyAmountMinor,
      },
    };
    yearlyPriceIds = {
      saas_pro: catalogCheckoutYearlyPriceId(
        "saas_pro",
        offers,
        envPriceIds.pro,
      ),
      saas_family: catalogCheckoutYearlyPriceId(
        "saas_family",
        offers,
        envPriceIds.family,
      ),
    };
  } catch {
    // Unknown yearly ids: hide the toggle rather than show a price we cannot charge.
    yearlyPriceConfiguredByPlan = {};
  }
  if (input.stripeConfigured) {
    await scheduleCanonAmountCheck([
      {
        planId: "saas_pro",
        interval: "month",
        priceId: envPriceIds.pro,
      },
      {
        planId: "saas_pro",
        interval: "year",
        priceId: yearlyPriceIds.saas_pro,
      },
      {
        planId: "saas_family",
        interval: "month",
        priceId: envPriceIds.family,
      },
      {
        planId: "saas_family",
        interval: "year",
        priceId: yearlyPriceIds.saas_family,
      },
    ]);
  }
  return { yearlyPriceConfiguredByPlan, amountsByPlan };
}

function monthlyCatalogPriceId(plan: SaasSubscriptionPlan): string | null {
  const prices = getSaasPriceIds();
  const priceId = plan === "saas_pro" ? prices.pro : prices.family;
  const trimmed = priceId?.trim() ?? "";
  return trimmed || null;
}

function resolveEnvPriceId(plan: SaasSubscriptionPlan): string {
  const priceId = monthlyCatalogPriceId(plan);
  if (!priceId) {
    throw new SubscriptionError("SUBSCRIPTION_PRICE_NOT_CONFIGURED");
  }
  return priceId;
}

export async function resolveSubscriptionCheckoutPrice(
  plan: SaasSubscriptionPlan,
  options?: {
    offerSlug?: string | null;
    preferInterval?: "month" | "year";
  },
): Promise<{
  priceId: string;
  offerSlug: string | null;
  trialDaysOverride: number | null;
}> {
  if (options?.preferInterval === "year") {
    const monthlyId = monthlyCatalogPriceId(plan);
    const fromOffer = await resolveCheckoutPriceFromOfferSlug({
      offerSlug: options.offerSlug,
      planId: plan,
      preferInterval: "year",
    });
    if (fromOffer) {
      const yearly = resolveYearlyCheckoutPriceId(fromOffer.priceId);
      if (!yearly.ok || (monthlyId && yearly.priceId === monthlyId)) {
        throw new SubscriptionError("YEARLY_PRICE_NOT_CONFIGURED");
      }
      return {
        priceId: yearly.priceId,
        offerSlug: fromOffer.offerSlug,
        trialDaysOverride: fromOffer.trialDaysOverride,
      };
    }
    const { offers } = await getLiveOffersAndCampaigns();
    const yearly = resolveYearlyCheckoutPriceId(
      catalogCheckoutYearlyPriceId(plan, offers, monthlyId),
    );
    if (!yearly.ok) {
      throw new SubscriptionError(yearly.code);
    }
    return {
      priceId: yearly.priceId,
      offerSlug: null,
      trialDaysOverride: null,
    };
  }

  const fromOffer = await resolveCheckoutPriceFromOfferSlug({
    offerSlug: options?.offerSlug,
    planId: plan,
    preferInterval: options?.preferInterval,
  });
  if (fromOffer) {
    return {
      priceId: fromOffer.priceId,
      offerSlug: fromOffer.offerSlug,
      trialDaysOverride: fromOffer.trialDaysOverride,
    };
  }
  return {
    priceId: resolveEnvPriceId(plan),
    offerSlug: null,
    trialDaysOverride: null,
  };
}

/** Monthly and yearly catalog price ids for a plan, as shown today. */
export async function loadCatalogPriceIdsForPlan(
  plan: SaasSubscriptionPlan,
): Promise<{ monthPriceId: string | null; yearPriceId: string | null }> {
  const monthPriceId = monthlyCatalogPriceId(plan);
  const { offers } = await getLiveOffersAndCampaigns();
  return {
    monthPriceId,
    yearPriceId: catalogCheckoutYearlyPriceId(plan, offers, monthPriceId),
  };
}

/** Price id for an in-app change on a live subscription. */
export async function resolveInAppSubscriptionChangePriceId(input: {
  targetPlan: SaasSubscriptionPlan;
  currentInterval: string | null | undefined;
  preferInterval?: "month" | "year";
}): Promise<string> {
  // An explicit interval from the Plans toggle wins. Year uses the live
  // yearly price id and never the monthly catalog price. With no interval,
  // the subscription keeps its current interval.
  const { offers } = await getLiveOffersAndCampaigns();
  const requestedInterval = input.preferInterval;
  if (requestedInterval === "year") {
    const yearly = resolveYearlyCheckoutPriceId(
      catalogCheckoutYearlyPriceId(
        input.targetPlan,
        offers,
        monthlyCatalogPriceId(input.targetPlan),
      ),
    );
    if (!yearly.ok) {
      throw new SubscriptionError(yearly.code);
    }
    return yearly.priceId;
  }
  if (requestedInterval === "month") {
    return resolveEnvPriceId(input.targetPlan);
  }
  const resolvedPrice = resolveInAppPlanChangePrice({
    targetPlan: input.targetPlan,
    currentInterval: input.currentInterval,
    envPriceId: resolveEnvPriceId(input.targetPlan),
    offers,
  });
  if (!resolvedPrice.ok) {
    throw new SubscriptionError(resolvedPrice.code);
  }
  return resolvedPrice.priceId;
}
