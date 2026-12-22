import { describe, expect, it } from "vitest";

import {
  assertCheckoutSubscriptionTrialDays,
  assertRetrievedCheckoutSessionTrialConfig,
  buildSaasPlanCards,
  canSelectPaidPlan,
  canUpgradeToPlan,
  isPlanDowngrade,
  isSaasPlanId,
  parseSaasHighlightPlanId,
  resolveBillingUsagePolicyKind,
} from "@/lib/billing/subscriptions-shared";

describe("parseSaasHighlightPlanId", () => {
  it("accepts short and full plan slugs", () => {
    expect(parseSaasHighlightPlanId("family")).toBe("saas_family");
    expect(parseSaasHighlightPlanId("saas_family")).toBe("saas_family");
    expect(parseSaasHighlightPlanId("pro")).toBe("saas_pro");
    expect(parseSaasHighlightPlanId("solo")).toBe("saas_pro");
    expect(parseSaasHighlightPlanId("saas_pro")).toBe("saas_pro");
    expect(parseSaasHighlightPlanId("free")).toBeNull();
    expect(parseSaasHighlightPlanId(null)).toBeNull();
  });
});

describe("isSaasPlanId", () => {
  it("accepts SaaS plan ids only", () => {
    expect(isSaasPlanId("saas_free")).toBe(true);
    expect(isSaasPlanId("saas_pro")).toBe(true);
    expect(isSaasPlanId("sovereign_full")).toBe(false);
  });
});

describe("canSelectPaidPlan", () => {
  it("allows comped conversion at the same tier", () => {
    expect(
      canSelectPaidPlan("saas_family", "saas_family", {
        isComped: true,
        hasActiveSubscription: false,
      }),
    ).toBe(true);
    expect(
      canSelectPaidPlan("saas_pro", "saas_family", {
        isComped: true,
        hasActiveSubscription: false,
      }),
    ).toBe(true);
    expect(
      canSelectPaidPlan("saas_family", "saas_pro", {
        isComped: true,
        hasActiveSubscription: false,
      }),
    ).toBe(false);
  });

  it("allows signup-trial conversion at the same Solo tier", () => {
    expect(
      canSelectPaidPlan("saas_pro", "saas_pro", {
        isSignupTrial: true,
        hasActiveSubscription: false,
      }),
    ).toBe(true);
    expect(
      canSelectPaidPlan("saas_pro", "saas_family", {
        isSignupTrial: true,
        hasActiveSubscription: false,
      }),
    ).toBe(true);
  });

  it("requires a higher tier when not comped and no active sub", () => {
    expect(canSelectPaidPlan("saas_pro", "saas_pro")).toBe(false);
    expect(canSelectPaidPlan("saas_pro", "saas_family")).toBe(true);
    expect(canSelectPaidPlan("saas_family", "saas_pro")).toBe(false);
  });

  it("allows paid plan switches when a subscription is active", () => {
    expect(
      canSelectPaidPlan("saas_family", "saas_pro", {
        hasActiveSubscription: true,
      }),
    ).toBe(true);
    expect(
      canSelectPaidPlan("saas_pro", "saas_family", {
        hasActiveSubscription: true,
      }),
    ).toBe(true);
    expect(
      canSelectPaidPlan("saas_family", "saas_family", {
        hasActiveSubscription: true,
      }),
    ).toBe(false);
  });
});

describe("isPlanDowngrade", () => {
  it("detects lower-tier paid moves", () => {
    expect(isPlanDowngrade("saas_family", "saas_pro")).toBe(true);
    expect(isPlanDowngrade("saas_pro", "saas_family")).toBe(false);
    expect(isPlanDowngrade("saas_free", "saas_pro")).toBe(false);
  });
});

describe("canUpgradeToPlan", () => {
  it("allows upgrades up the ladder", () => {
    expect(canUpgradeToPlan("saas_free", "saas_pro")).toBe(true);
    expect(canUpgradeToPlan("saas_free", "saas_family")).toBe(true);
    expect(canUpgradeToPlan("saas_pro", "saas_family")).toBe(true);
    expect(canUpgradeToPlan("saas_family", "saas_pro")).toBe(false);
    expect(canUpgradeToPlan("sovereign_full", "saas_pro")).toBe(false);
  });
});

describe("assertCheckoutSubscriptionTrialDays", () => {
  it("requires trial_period_days when STRIPE_SAAS_TRIAL_DAYS > 0", () => {
    expect(() =>
      assertCheckoutSubscriptionTrialDays(34, { trial_period_days: 34 }),
    ).not.toThrow();
    expect(() =>
      assertCheckoutSubscriptionTrialDays(34, { trial_period_days: 14 }),
    ).toThrow(/CHECKOUT_TRIAL_PERIOD_DAYS_MISMATCH/);
    expect(() => assertCheckoutSubscriptionTrialDays(34, {})).toThrow(
      /CHECKOUT_TRIAL_PERIOD_DAYS_MISMATCH/,
    );
  });

  it("rejects trial_period_days when trials are disabled", () => {
    expect(() => assertCheckoutSubscriptionTrialDays(0, {})).not.toThrow();
    expect(() =>
      assertCheckoutSubscriptionTrialDays(0, { trial_period_days: 34 }),
    ).toThrow(/CHECKOUT_TRIAL_PERIOD_DAYS_MISMATCH/);
  });
});

describe("assertRetrievedCheckoutSessionTrialConfig", () => {
  it("requires if_required payment collection for trialing checkout", () => {
    expect(() =>
      assertRetrievedCheckoutSessionTrialConfig(
        { payment_method_collection: "if_required" },
        34,
      ),
    ).not.toThrow();
    expect(() =>
      assertRetrievedCheckoutSessionTrialConfig(
        { payment_method_collection: "always" },
        34,
      ),
    ).toThrow(/CHECKOUT_TRIAL_SESSION_MISMATCH/);
  });

  it("allows always collection when trial days are zero", () => {
    expect(() =>
      assertRetrievedCheckoutSessionTrialConfig(
        { payment_method_collection: "always" },
        0,
      ),
    ).not.toThrow();
  });
});

describe("buildSaasPlanCards", () => {
  it("marks current plan and checkout upgrade targets from free", () => {
    const cards = buildSaasPlanCards({
      currentPlanId: "saas_free",
      subscriptionsEnabled: true,
      hasActiveSubscription: false,
      priceLabels: { saas_pro: "€12/mo", saas_family: "€24/mo" },
    });
    expect(cards.find((c) => c.planId === "saas_free")?.isCurrent).toBe(true);
    expect(cards.find((c) => c.planId === "saas_pro")?.canUpgrade).toBe(true);
    expect(cards.find((c) => c.planId === "saas_pro")?.canCheckoutUpgrade).toBe(
      true,
    );
    expect(cards.find((c) => c.planId === "saas_pro")?.canInAppUpgrade).toBe(
      false,
    );
  });

  it("uses in-app upgrade when subscription is active", () => {
    const cards = buildSaasPlanCards({
      currentPlanId: "saas_pro",
      subscriptionsEnabled: true,
      hasActiveSubscription: true,
    });
    const family = cards.find((c) => c.planId === "saas_family");
    expect(family?.canCheckoutUpgrade).toBe(false);
    expect(family?.canInAppUpgrade).toBe(true);
    expect(family?.canInAppDowngrade).toBe(false);
  });

  it("hides in-app switch CTAs when the subscription is past due", () => {
    const cards = buildSaasPlanCards({
      currentPlanId: "saas_family",
      subscriptionsEnabled: true,
      hasActiveSubscription: true,
      subscriptionStatus: "past_due",
    });
    const pro = cards.find((c) => c.planId === "saas_pro");
    expect(pro?.canInAppUpgrade).toBe(false);
    expect(pro?.canCheckoutUpgrade).toBe(false);
  });

  it("allows in-app downgrade from family to pro when subscribed", () => {
    const cards = buildSaasPlanCards({
      currentPlanId: "saas_family",
      subscriptionsEnabled: true,
      hasActiveSubscription: true,
    });
    const pro = cards.find((c) => c.planId === "saas_pro");
    expect(pro?.canCheckoutUpgrade).toBe(false);
    expect(pro?.canInAppUpgrade).toBe(true);
    expect(pro?.canInAppDowngrade).toBe(true);
  });

  it("maps usage-tab policy for free, card, bitcoin, and overdue cases", () => {
    expect(resolveBillingUsagePolicyKind({ currentPlanId: "saas_free" })).toBe(
      "free",
    );
    expect(
      resolveBillingUsagePolicyKind({
        currentPlanId: "saas_family",
        paymentMethod: "stripe",
        subscriptionStatus: "active",
      }),
    ).toBe("stripe_family");
    expect(
      resolveBillingUsagePolicyKind({
        currentPlanId: "saas_pro",
        paymentMethod: "btcpay",
        subscriptionStatus: "active",
      }),
    ).toBe("btcpay_solo");
    expect(
      resolveBillingUsagePolicyKind({
        currentPlanId: "saas_family",
        paymentMethod: "stripe",
        subscriptionStatus: "past_due",
      }),
    ).toBe("past_due");
    expect(
      resolveBillingUsagePolicyKind({
        currentPlanId: "saas_pro",
        paymentMethod: "stripe",
        subscriptionStatus: "incomplete",
      }),
    ).toBe("inactive");
  });

  it("stamps canon amounts and nulls yearly when that id is not configured", () => {
    const cards = buildSaasPlanCards({
      currentPlanId: "saas_free",
      subscriptionsEnabled: true,
      yearlyPriceConfiguredByPlan: { saas_pro: true, saas_family: false },
      amountsByPlan: {
        saas_pro: { monthlyAmountMinor: 1299, yearlyAmountMinor: 9900 },
        saas_family: { monthlyAmountMinor: 1799, yearlyAmountMinor: null },
      },
    });
    expect(cards.find((c) => c.planId === "saas_pro")).toMatchObject({
      yearlyPriceConfigured: true,
      monthlyAmountMinor: 1299,
      yearlyAmountMinor: 9900,
    });
    expect(cards.find((c) => c.planId === "saas_family")).toMatchObject({
      yearlyPriceConfigured: false,
      monthlyAmountMinor: 1799,
      yearlyAmountMinor: null,
    });
    expect(cards.find((c) => c.planId === "saas_free")).toMatchObject({
      monthlyAmountMinor: null,
      yearlyAmountMinor: null,
    });
  });

  it("allows checkout conversion for comped households at current tier", () => {
    const cards = buildSaasPlanCards({
      currentPlanId: "saas_family",
      subscriptionsEnabled: true,
      hasActiveSubscription: false,
      isComped: true,
    });
    const family = cards.find((c) => c.planId === "saas_family");
    expect(family?.canUpgrade).toBe(true);
    expect(family?.canCheckoutUpgrade).toBe(true);
    expect(family?.canInAppUpgrade).toBe(false);
  });
});
