import { MARKETING_PAID_PLAN_AMOUNTS } from "@captain/marketing-shared/plans-content-shared";
import { describe, expect, it } from "vitest";

import {
  catalogCheckoutYearlyPriceId,
  floorYearlySavingsPercent,
  formatInAppEurAmount,
  formatInAppYearlyOfferCopy,
  inAppCheckoutIntervalDecision,
  inAppMaxYearlySavingsPercent,
  inAppPlanDisplayedPrice,
  inAppPlanShowsYearlyPrice,
  inAppPlansIntervalToggleVisible,
  inAppPlanYearlyBlocked,
  inAppPlanYearlyLines,
  resolveYearlyCheckoutPriceId,
} from "@/lib/billing/in-app-plans-interval-shared";
import { formatMessage } from "@/lib/i18n/message-format";

const SOLO_AMOUNTS = MARKETING_PAID_PLAN_AMOUNTS.saas_pro;
const FAMILY_AMOUNTS = MARKETING_PAID_PLAN_AMOUNTS.saas_family;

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

describe("catalogCheckoutYearlyPriceId", () => {
  it("uses the first live offer yearly id, same pick as checkoutPriceIds.yearly", () => {
    expect(
      catalogCheckoutYearlyPriceId("saas_pro", [
        { ...soloYear, sortOrder: 5, stripePriceIdYearly: "price_later" },
        { ...soloYear, sortOrder: 1, stripePriceIdYearly: "price_first" },
      ]),
    ).toBe("price_first");
  });

  it("ignores a later offer when the first live offer has no yearly id", () => {
    expect(
      catalogCheckoutYearlyPriceId("saas_family", [
        { ...familyYear, sortOrder: 0, stripePriceIdYearly: null },
        { ...familyYear, sortOrder: 3, stripePriceIdYearly: "price_other" },
      ]),
    ).toBeNull();
  });

  it("ignores drafts and a yearly id that is the monthly price", () => {
    expect(
      catalogCheckoutYearlyPriceId("saas_pro", [
        { ...soloYear, status: "draft" },
      ]),
    ).toBeNull();
    expect(
      catalogCheckoutYearlyPriceId(
        "saas_pro",
        [{ ...soloYear, stripePriceIdYearly: "price_solo_month" }],
        "price_solo_month",
      ),
    ).toBeNull();
  });
});

describe("in-app interval guard", () => {
  const plans = [
    { planId: "saas_free", yearlyPriceConfigured: false },
    {
      planId: "saas_pro",
      yearlyPriceConfigured: true,
      monthlyAmountMinor: SOLO_AMOUNTS.monthlyMinor,
      yearlyAmountMinor: SOLO_AMOUNTS.yearlyMinor,
    },
    { planId: "saas_family", yearlyPriceConfigured: false },
  ];

  it("hides the toggle when no paid plan has a yearly price, or Stripe is unavailable", () => {
    expect(
      inAppPlansIntervalToggleVisible({
        stripeRailAvailable: true,
        plans: plans.map((plan) => ({ ...plan, yearlyPriceConfigured: false })),
      }),
    ).toBe(false);
    expect(
      inAppPlansIntervalToggleVisible({
        stripeRailAvailable: false,
        plans,
      }),
    ).toBe(false);
    expect(
      inAppPlansIntervalToggleVisible({
        stripeRailAvailable: true,
        plans,
      }),
    ).toBe(true);
    expect(
      inAppPlansIntervalToggleVisible({
        stripeRailAvailable: true,
        plans: [
          {
            planId: "saas_pro",
            yearlyPriceConfigured: true,
            monthlyAmountMinor: SOLO_AMOUNTS.monthlyMinor,
            yearlyAmountMinor: null,
          },
        ],
      }),
    ).toBe(false);
  });

  it("shows a yearly price only for a plan whose yearly id is configured", () => {
    expect(
      inAppPlanShowsYearlyPrice({
        planId: "saas_pro",
        yearlyConfigured: true,
        selected: "year",
        toggleVisible: true,
        monthlyAmountMinor: SOLO_AMOUNTS.monthlyMinor,
        yearlyAmountMinor: SOLO_AMOUNTS.yearlyMinor,
      }),
    ).toBe(true);
    expect(
      inAppPlanShowsYearlyPrice({
        planId: "saas_family",
        yearlyConfigured: false,
        selected: "year",
        toggleVisible: true,
        monthlyAmountMinor: FAMILY_AMOUNTS.monthlyMinor,
        yearlyAmountMinor: null,
      }),
    ).toBe(false);
    expect(
      inAppPlanShowsYearlyPrice({
        planId: "saas_pro",
        yearlyConfigured: true,
        selected: "month",
        toggleVisible: true,
        monthlyAmountMinor: SOLO_AMOUNTS.monthlyMinor,
        yearlyAmountMinor: SOLO_AMOUNTS.yearlyMinor,
      }),
    ).toBe(false);
    expect(
      inAppPlanShowsYearlyPrice({
        planId: "saas_free",
        yearlyConfigured: true,
        selected: "year",
        toggleVisible: true,
      }),
    ).toBe(false);
    expect(
      inAppPlanShowsYearlyPrice({
        planId: "saas_pro",
        yearlyConfigured: true,
        selected: "year",
        toggleVisible: true,
        monthlyAmountMinor: SOLO_AMOUNTS.monthlyMinor,
        yearlyAmountMinor: null,
      }),
    ).toBe(false);
  });

  it("blocks yearly checkout for a plan with no yearly id and never sends month instead", () => {
    expect(
      inAppPlanYearlyBlocked({
        planId: "saas_family",
        yearlyConfigured: false,
        selected: "year",
        toggleVisible: true,
      }),
    ).toBe(true);
    expect(
      inAppCheckoutIntervalDecision({
        toggleVisible: true,
        selected: "year",
        planId: "saas_family",
        yearlyConfigured: false,
      }),
    ).toEqual({ blocked: true });
    expect(
      inAppCheckoutIntervalDecision({
        toggleVisible: true,
        selected: "year",
        planId: "saas_pro",
        yearlyConfigured: true,
        monthlyAmountMinor: SOLO_AMOUNTS.monthlyMinor,
        yearlyAmountMinor: SOLO_AMOUNTS.yearlyMinor,
      }),
    ).toEqual({ interval: "year", blocked: false });
    expect(
      inAppCheckoutIntervalDecision({
        toggleVisible: true,
        selected: "month",
        planId: "saas_pro",
        yearlyConfigured: true,
        monthlyAmountMinor: SOLO_AMOUNTS.monthlyMinor,
        yearlyAmountMinor: SOLO_AMOUNTS.yearlyMinor,
      }),
    ).toEqual({ interval: "month", blocked: false });
    expect(
      inAppCheckoutIntervalDecision({
        toggleVisible: false,
        selected: "year",
        planId: "saas_pro",
        yearlyConfigured: true,
        monthlyAmountMinor: SOLO_AMOUNTS.monthlyMinor,
        yearlyAmountMinor: SOLO_AMOUNTS.yearlyMinor,
      }),
    ).toEqual({ blocked: false });
    expect(
      inAppCheckoutIntervalDecision({
        toggleVisible: true,
        selected: "year",
        planId: "saas_pro",
        yearlyConfigured: true,
        monthlyAmountMinor: SOLO_AMOUNTS.monthlyMinor,
        yearlyAmountMinor: null,
      }),
    ).toEqual({ blocked: true });
  });

  it("shows the yearly total with the savings badge, and never the monthly price", () => {
    expect(
      inAppPlanDisplayedPrice({
        planId: "saas_pro",
        yearlyConfigured: true,
        selected: "year",
        toggleVisible: true,
        monthlyPrice: "12,99 €/Monat",
        yearlyTotal: "99 € im Jahr",
        yearlyEquivalent: "≈ 8,25 €/Monat",
        yearlySavings: "36 % gespart",
        monthlyAmountMinor: SOLO_AMOUNTS.monthlyMinor,
        yearlyAmountMinor: SOLO_AMOUNTS.yearlyMinor,
      }),
    ).toEqual({
      price: "99 € im Jahr",
      caption: "≈ 8,25 €/Monat",
      savings: "36 % gespart",
      showYearly: true,
      yearlyBlocked: false,
    });
    expect(
      inAppPlanDisplayedPrice({
        planId: "saas_family",
        yearlyConfigured: false,
        selected: "year",
        toggleVisible: true,
        monthlyPrice: "17,99 €/Monat",
        yearlyTotal: "139 € im Jahr",
        yearlyEquivalent: "≈ 11,58 €/Monat",
        yearlySavings: "35 % gespart",
      }),
    ).toMatchObject({
      price: "17,99 €/Monat",
      savings: null,
      showYearly: false,
      yearlyBlocked: true,
    });
  });

  it("floors a raw x.9 savings percent", () => {
    // 250 * 12 = 3000; (3000 - 2673) / 3000 * 100 = 10.9
    expect(floorYearlySavingsPercent(250, 2673)).toBe(10);
    expect(((250 * 12 - 2673) / (250 * 12)) * 100).toBeCloseTo(10.9, 5);
  });

  it("floors Solo to 36 and Familie to 35 from the configured prices", () => {
    expect(SOLO_AMOUNTS).toEqual({
      monthlyMinor: 1299,
      yearlyMinor: 9900,
      currency: "EUR",
    });
    expect(FAMILY_AMOUNTS).toEqual({
      monthlyMinor: 1799,
      yearlyMinor: 13900,
      currency: "EUR",
    });
    expect(
      floorYearlySavingsPercent(
        SOLO_AMOUNTS.monthlyMinor,
        SOLO_AMOUNTS.yearlyMinor,
      ),
    ).toBe(36);
    expect(
      floorYearlySavingsPercent(
        FAMILY_AMOUNTS.monthlyMinor,
        FAMILY_AMOUNTS.yearlyMinor,
      ),
    ).toBe(35);
    // 1 - 9900/15588 ≈ 36.5 → 36; 1 - 13900/21588 ≈ 35.6 → 35
    expect(SOLO_AMOUNTS.monthlyMinor * 12).toBe(15588);
    expect(FAMILY_AMOUNTS.monthlyMinor * 12).toBe(21588);
  });

  it("renders yearly copy from the configured amounts and hides the badge on monthly", () => {
    const de = {
      totalTemplate: "{amount} im Jahr",
      equivalentTemplate: "≈ {amount}/Monat",
      savingsTemplate: "Spare {percent} % jährlich",
    };
    const solo = inAppPlanYearlyLines({
      monthlyAmountMinor: SOLO_AMOUNTS.monthlyMinor,
      yearlyAmountMinor: SOLO_AMOUNTS.yearlyMinor,
      uiLocale: "de",
      ...de,
    });
    const family = inAppPlanYearlyLines({
      monthlyAmountMinor: FAMILY_AMOUNTS.monthlyMinor,
      yearlyAmountMinor: FAMILY_AMOUNTS.yearlyMinor,
      uiLocale: "de",
      ...de,
    });
    expect(solo.total).toBe(
      formatMessage(de.totalTemplate, {
        amount: formatInAppEurAmount(SOLO_AMOUNTS.yearlyMinor / 100, "de"),
      }),
    );
    expect(solo.equivalent).toBe(
      formatMessage(de.equivalentTemplate, {
        amount: formatInAppEurAmount(SOLO_AMOUNTS.yearlyMinor / 100 / 12, "de"),
      }),
    );
    expect(family.total).toBe(
      formatMessage(de.totalTemplate, {
        amount: formatInAppEurAmount(FAMILY_AMOUNTS.yearlyMinor / 100, "de"),
      }),
    );
    expect(family.equivalent).toBe(
      formatMessage(de.equivalentTemplate, {
        amount: formatInAppEurAmount(
          FAMILY_AMOUNTS.yearlyMinor / 100 / 12,
          "de",
        ),
      }),
    );
    expect(solo.total.replaceAll("\u00a0", " ")).toBe("99 € im Jahr");
    expect(solo.equivalent.replaceAll("\u00a0", " ")).toBe("≈ 8,25 €/Monat");
    expect(family.total.replaceAll("\u00a0", " ")).toBe("139 € im Jahr");
    expect(family.equivalent.replaceAll("\u00a0", " ")).toBe("≈ 11,58 €/Monat");
    expect(solo.savings).toBe("Spare 36 % jährlich");
    expect(family.savings).toBe("Spare 35 % jährlich");

    const en = formatInAppYearlyOfferCopy({
      monthlyAmountMinor: SOLO_AMOUNTS.monthlyMinor,
      yearlyAmountMinor: SOLO_AMOUNTS.yearlyMinor,
      uiLocale: "en",
      totalTemplate: "{amount} per year",
      equivalentTemplate: "≈ {amount}/month",
      savingsTemplate: "Save {percent}% yearly",
    });
    expect(en.savings).toBe("Save 36% yearly");
    expect(en.percent).toBe(36);

    const missing = inAppPlanYearlyLines({
      monthlyAmountMinor: SOLO_AMOUNTS.monthlyMinor,
      yearlyAmountMinor: null,
      uiLocale: "de",
      ...de,
    });
    expect(missing.savings).toBeNull();
    expect(missing.total).toBe("");

    const monthly = inAppPlanDisplayedPrice({
      planId: "saas_pro",
      yearlyConfigured: true,
      selected: "month",
      toggleVisible: true,
      monthlyPrice: "12,99 €",
      yearlyTotal: solo.total,
      yearlyEquivalent: solo.equivalent,
      yearlySavings: solo.savings,
      monthlyAmountMinor: SOLO_AMOUNTS.monthlyMinor,
      yearlyAmountMinor: SOLO_AMOUNTS.yearlyMinor,
    });
    expect(monthly.savings).toBeNull();
    expect(monthly.showYearly).toBe(false);
    expect(monthly.price).toBe("12,99 €");
    expect(monthly.caption).toBeNull();

    const withPeriod = inAppPlanDisplayedPrice({
      planId: "saas_pro",
      yearlyConfigured: false,
      selected: "month",
      toggleVisible: false,
      monthlyPrice: "€12.99",
      yearlyTotal: "",
      yearlyEquivalent: "",
      yearlySavings: null,
      monthlyCaption: "per month",
    });
    expect(withPeriod).toMatchObject({
      price: "€12.99",
      caption: "per month",
      savings: null,
      showYearly: false,
    });

    const yearly = inAppPlanDisplayedPrice({
      planId: "saas_family",
      yearlyConfigured: true,
      selected: "year",
      toggleVisible: true,
      monthlyPrice: "17,99 €",
      yearlyTotal: family.total,
      yearlyEquivalent: family.equivalent,
      yearlySavings: family.savings,
      monthlyAmountMinor: FAMILY_AMOUNTS.monthlyMinor,
      yearlyAmountMinor: FAMILY_AMOUNTS.yearlyMinor,
    });
    expect(yearly.savings).toBe("Spare 35 % jährlich");
    expect(yearly.price.replaceAll("\u00a0", " ")).toBe("139 € im Jahr");
  });

  it("puts the larger yearly saving on the toggle, and none when yearly cannot be charged", () => {
    expect(
      inAppMaxYearlySavingsPercent([
        {
          planId: "saas_pro",
          yearlyPriceConfigured: true,
          monthlyAmountMinor: SOLO_AMOUNTS.monthlyMinor,
          yearlyAmountMinor: SOLO_AMOUNTS.yearlyMinor,
        },
        {
          planId: "saas_family",
          yearlyPriceConfigured: true,
          monthlyAmountMinor: FAMILY_AMOUNTS.monthlyMinor,
          yearlyAmountMinor: FAMILY_AMOUNTS.yearlyMinor,
        },
      ]),
    ).toBe(36);
    expect(
      inAppMaxYearlySavingsPercent([
        {
          planId: "saas_pro",
          yearlyPriceConfigured: false,
          monthlyAmountMinor: SOLO_AMOUNTS.monthlyMinor,
          yearlyAmountMinor: SOLO_AMOUNTS.yearlyMinor,
        },
      ]),
    ).toBeNull();
  });

  it("refuses to resolve an empty yearly price id", () => {
    expect(resolveYearlyCheckoutPriceId(null)).toEqual({
      ok: false,
      code: "YEARLY_PRICE_NOT_CONFIGURED",
    });
    expect(resolveYearlyCheckoutPriceId("  ")).toEqual({
      ok: false,
      code: "YEARLY_PRICE_NOT_CONFIGURED",
    });
    expect(resolveYearlyCheckoutPriceId(" price_solo_year ")).toEqual({
      ok: true,
      priceId: "price_solo_year",
    });
  });
});
