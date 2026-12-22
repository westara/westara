import { describe, expect, it } from "vitest";

import { getMarketingPlansPage } from "./marketing-copy";
import {
  floorYearlySavingsPercent,
  MARKETING_PAID_PLAN_AMOUNTS,
  MARKETING_PLANS_PAGE,
  marketingPaidPlanAmounts,
} from "./plans-content-shared";

describe("marketing paid plan amount canon", () => {
  it("keeps live /plans price strings byte-identical from the numeric canon", () => {
    const solo = MARKETING_PLANS_PAGE.plans[1];
    const family = MARKETING_PLANS_PAGE.plans[2];
    expect(solo.planId).toBe("saas_pro");
    expect(family.planId).toBe("saas_family");
    expect(solo.amounts).toEqual({
      monthlyMinor: 1299,
      yearlyMinor: 9900,
      currency: "EUR",
    });
    expect(family.amounts).toEqual({
      monthlyMinor: 1799,
      yearlyMinor: 13900,
      currency: "EUR",
    });
    expect(solo.priceFallback).toBe("€12.99/mo · €99/yr");
    expect(solo.yearlySavingsLabel).toBe("Save 36% yearly");
    expect(family.priceFallback).toBe("€17.99/mo · €139/yr");
    expect(family.yearlySavingsLabel).toBe("Save 35% yearly");

    const live = getMarketingPlansPage("en");
    expect(
      live.plans.find((plan) => plan.planId === "saas_pro")?.priceFallback,
    ).toBe("€12.99/mo · €99/yr");
    expect(
      live.plans.find((plan) => plan.planId === "saas_pro")?.yearlySavingsLabel,
    ).toBe("Save 36% yearly");
    expect(
      live.plans.find((plan) => plan.planId === "saas_family")?.priceFallback,
    ).toBe("€17.99/mo · €139/yr");
    expect(
      live.plans.find((plan) => plan.planId === "saas_family")
        ?.yearlySavingsLabel,
    ).toBe("Save 35% yearly");
  });

  it("floors Solo to 36 and Familie to 35 from the canon minor units", () => {
    const solo = MARKETING_PAID_PLAN_AMOUNTS.saas_pro;
    const family = MARKETING_PAID_PLAN_AMOUNTS.saas_family;
    expect(floorYearlySavingsPercent(solo.monthlyMinor, solo.yearlyMinor)).toBe(
      36,
    );
    expect(
      floorYearlySavingsPercent(family.monthlyMinor, family.yearlyMinor),
    ).toBe(35);
    expect(marketingPaidPlanAmounts("saas_free")).toBeNull();
    expect(marketingPaidPlanAmounts("saas_pro")).toEqual(solo);
  });
});
