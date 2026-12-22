/**
 * Price for an in-app plan change. The subscription keeps its interval.
 * A month stays on the env catalog price. A year uses the one live yearly
 * price for the target plan. Several yearly prices, or none, refuse the
 * change so a yearly household is not moved onto the monthly price.
 */

export type InAppOfferPrice = {
  planId: "saas_pro" | "saas_family";
  status: string;
  stripePriceIdYearly: string | null;
};

export type InAppPlanPriceResult =
  | { ok: true; priceId: string }
  | { ok: false; code: "SUBSCRIPTION_PRICE_NOT_CONFIGURED" };

export function resolveInAppPlanChangePrice(input: {
  targetPlan: "saas_pro" | "saas_family";
  currentInterval: string | null | undefined;
  envPriceId: string;
  offers: readonly InAppOfferPrice[];
}): InAppPlanPriceResult {
  const envPriceId = input.envPriceId.trim();
  if (!envPriceId) {
    return { ok: false, code: "SUBSCRIPTION_PRICE_NOT_CONFIGURED" };
  }
  if (input.currentInterval !== "year") {
    return { ok: true, priceId: envPriceId };
  }

  const yearly = new Set<string>();
  for (const offer of input.offers) {
    if (offer.status !== "live" || offer.planId !== input.targetPlan) continue;
    const id = offer.stripePriceIdYearly?.trim();
    if (id) yearly.add(id);
  }
  if (yearly.size === 1) {
    const [only] = yearly;
    if (only) return { ok: true, priceId: only };
  }
  if (yearly.has(envPriceId)) {
    return { ok: true, priceId: envPriceId };
  }
  return { ok: false, code: "SUBSCRIPTION_PRICE_NOT_CONFIGURED" };
}
