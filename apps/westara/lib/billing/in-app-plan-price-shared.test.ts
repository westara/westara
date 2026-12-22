import { describe, expect, it } from "vitest";

import { resolveInAppPlanChangePrice } from "@/lib/billing/in-app-plan-price-shared";

const familyYear = {
  planId: "saas_family" as const,
  status: "live",
  stripePriceIdYearly: "price_fam_year",
};

describe("resolveInAppPlanChangePrice", () => {
  it("keeps a monthly subscription on the env catalog price", () => {
    expect(
      resolveInAppPlanChangePrice({
        targetPlan: "saas_family",
        currentInterval: "month",
        envPriceId: "price_fam",
        offers: [familyYear],
      }),
    ).toEqual({ ok: true, priceId: "price_fam" });
  });

  it("uses the single live yearly price for a yearly subscription", () => {
    expect(
      resolveInAppPlanChangePrice({
        targetPlan: "saas_family",
        currentInterval: "year",
        envPriceId: "price_fam",
        offers: [familyYear],
      }),
    ).toEqual({ ok: true, priceId: "price_fam_year" });
  });

  it("refuses a yearly change when several live yearly prices exist", () => {
    expect(
      resolveInAppPlanChangePrice({
        targetPlan: "saas_family",
        currentInterval: "year",
        envPriceId: "price_fam",
        offers: [
          familyYear,
          { ...familyYear, stripePriceIdYearly: "price_fam_year_founder" },
        ],
      }),
    ).toEqual({ ok: false, code: "SUBSCRIPTION_PRICE_NOT_CONFIGURED" });
  });

  it("refuses a yearly change when no live yearly price exists", () => {
    expect(
      resolveInAppPlanChangePrice({
        targetPlan: "saas_family",
        currentInterval: "year",
        envPriceId: "price_fam",
        offers: [{ ...familyYear, status: "archived" }],
      }),
    ).toEqual({ ok: false, code: "SUBSCRIPTION_PRICE_NOT_CONFIGURED" });
  });
});
