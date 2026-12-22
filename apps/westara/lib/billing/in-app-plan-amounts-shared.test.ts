import { describe, expect, it } from "vitest";

import {
  saasPlanCanonAmounts,
  saasPlanCanonAmountsFromOffers,
  stripeUnitAmountMismatchesCanon,
} from "@/lib/billing/in-app-plan-amounts-shared";

const soloYear = {
  planId: "saas_pro",
  status: "live",
  sortOrder: 1,
  stripePriceIdYearly: "price_solo_year",
};

const familyYear = {
  planId: "saas_family",
  status: "live",
  sortOrder: 2,
  stripePriceIdYearly: "price_fam_year",
};

describe("saasPlanCanonAmountsFromOffers", () => {
  it("stamps canon amounts on paid cards when the yearly id is live", () => {
    const solo = saasPlanCanonAmountsFromOffers({
      planId: "saas_pro",
      offers: [soloYear, familyYear],
      monthlyPriceId: "price_solo_month",
    });
    const family = saasPlanCanonAmountsFromOffers({
      planId: "saas_family",
      offers: [soloYear, familyYear],
      monthlyPriceId: "price_fam_month",
    });
    expect(solo).toEqual({
      monthlyAmountMinor: 1299,
      yearlyAmountMinor: 9900,
      yearlyPriceConfigured: true,
    });
    expect(family).toEqual({
      monthlyAmountMinor: 1799,
      yearlyAmountMinor: 13900,
      yearlyPriceConfigured: true,
    });
  });

  it("keeps monthly canon and nulls yearly when the yearly id is missing", () => {
    const family = saasPlanCanonAmountsFromOffers({
      planId: "saas_family",
      offers: [{ ...familyYear, stripePriceIdYearly: null }, { ...soloYear }],
      monthlyPriceId: "price_fam_month",
    });
    expect(family).toEqual({
      monthlyAmountMinor: 1799,
      yearlyAmountMinor: null,
      yearlyPriceConfigured: false,
    });
  });

  it("nulls yearly when the yearly column is the monthly catalog price", () => {
    const solo = saasPlanCanonAmountsFromOffers({
      planId: "saas_pro",
      offers: [{ ...soloYear, stripePriceIdYearly: "price_solo_month" }],
      monthlyPriceId: "price_solo_month",
    });
    expect(solo.yearlyPriceConfigured).toBe(false);
    expect(solo.yearlyAmountMinor).toBeNull();
    expect(solo.monthlyAmountMinor).toBe(1299);
  });

  it("returns null amounts for Free", () => {
    expect(
      saasPlanCanonAmounts({
        planId: "saas_free",
        yearlyPriceConfigured: true,
      }),
    ).toEqual({
      monthlyAmountMinor: null,
      yearlyAmountMinor: null,
      yearlyPriceConfigured: false,
    });
  });
});

describe("stripeUnitAmountMismatchesCanon", () => {
  it("is a mismatch when Stripe cents or currency disagree with the canon", () => {
    expect(
      stripeUnitAmountMismatchesCanon({
        stripeAmountMinor: 1299,
        stripeCurrency: "eur",
        canonAmountMinor: 1299,
        canonCurrency: "EUR",
      }),
    ).toBe(false);
    expect(
      stripeUnitAmountMismatchesCanon({
        stripeAmountMinor: 9999,
        stripeCurrency: "eur",
        canonAmountMinor: 1299,
        canonCurrency: "EUR",
      }),
    ).toBe(true);
    expect(
      stripeUnitAmountMismatchesCanon({
        stripeAmountMinor: 1299,
        stripeCurrency: "usd",
        canonAmountMinor: 1299,
        canonCurrency: "EUR",
      }),
    ).toBe(true);
    expect(
      stripeUnitAmountMismatchesCanon({
        stripeAmountMinor: null,
        stripeCurrency: "eur",
        canonAmountMinor: 1299,
        canonCurrency: "EUR",
      }),
    ).toBe(false);
  });
});
