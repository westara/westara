import { describe, expect, it } from "vitest";

import {
  addIsoCalendarDays,
  billingCancellationStayOffer,
  billingPeriodDateKind,
  buildCompedBillingFlags,
  buildSaasPlanCards,
  parseSaasHighlightPlanId,
  resolveBillingUsagePolicyKind,
  reviewCheckoutBilledFromYmd,
  shouldEndTrialOnPlanChange,
  shouldHideInheritedFamilyCheckout,
  showPaidPlanChangeTimingNote,
  showPaymentFailedCallout,
} from "./subscriptions-shared";

describe("parseSaasHighlightPlanId", () => {
  it("maps deep-link aliases to paid plans", () => {
    expect(parseSaasHighlightPlanId("solo")).toBe("saas_pro");
    expect(parseSaasHighlightPlanId("pro")).toBe("saas_pro");
    expect(parseSaasHighlightPlanId("saas_pro")).toBe("saas_pro");
    expect(parseSaasHighlightPlanId("family")).toBe("saas_family");
    expect(parseSaasHighlightPlanId("saas_family")).toBe("saas_family");
  });

  it("returns null for free / unknown", () => {
    expect(parseSaasHighlightPlanId(null)).toBeNull();
    expect(parseSaasHighlightPlanId("free")).toBeNull();
    expect(parseSaasHighlightPlanId("saas_free")).toBeNull();
  });
});

describe("shouldHideInheritedFamilyCheckout", () => {
  it("hides Family checkout when the captain is seated on someone else's Family", () => {
    expect(shouldHideInheritedFamilyCheckout(null)).toBe(false);
    expect(shouldHideInheritedFamilyCheckout(undefined)).toBe(false);
    expect(
      shouldHideInheritedFamilyCheckout({
        ownerName: "Ada",
        role: "member",
        householdName: "Ada household",
      }),
    ).toBe(true);
  });
});

describe("buildCompedBillingFlags", () => {
  it("surfaces active comped state with labels", () => {
    const flags = buildCompedBillingFlags({
      billingMode: "comped",
      compedUntil: "2026-12-31T00:00:00.000Z",
      compedNote: "beta",
      now: new Date("2026-07-01T00:00:00.000Z"),
    });
    expect(flags.isComped).toBe(true);
    expect(flags.compedNote).toBe("beta");
    expect(flags.compedUntilLabel).toBeTruthy();
  });

  it("offers a smaller step only to the Family owner", () => {
    expect(
      billingCancellationStayOffer({
        currentPlanId: "saas_family",
        isOwner: true,
      }),
    ).toEqual({ showNote: true, offerSolo: true });
    expect(
      billingCancellationStayOffer({
        currentPlanId: "saas_pro",
        isOwner: true,
      }),
    ).toEqual({ showNote: true, offerSolo: false });
    expect(
      billingCancellationStayOffer({
        currentPlanId: "saas_family",
        isOwner: false,
      }),
    ).toEqual({ showNote: true, offerSolo: false });
    expect(
      billingCancellationStayOffer({
        currentPlanId: "saas_free",
        isOwner: true,
      }),
    ).toEqual({ showNote: false, offerSolo: false });
  });

  it("picks a usage-tab policy for each billing case", () => {
    expect(resolveBillingUsagePolicyKind({ currentPlanId: "saas_free" })).toBe(
      "free",
    );
    expect(
      resolveBillingUsagePolicyKind({
        currentPlanId: "saas_pro",
        isComped: true,
      }),
    ).toBe("comped");
    expect(
      resolveBillingUsagePolicyKind({
        currentPlanId: "saas_pro",
        isSignupTrial: true,
      }),
    ).toBe("signup_trial");
    expect(
      resolveBillingUsagePolicyKind({
        currentPlanId: "saas_pro",
        paymentMethod: "stripe",
        subscriptionStatus: "trialing",
      }),
    ).toBe("stripe_trial");
    expect(
      resolveBillingUsagePolicyKind({
        currentPlanId: "saas_pro",
        paymentMethod: "stripe",
        subscriptionStatus: "active",
      }),
    ).toBe("stripe_solo");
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
        paymentMethod: "btcpay",
        subscriptionStatus: "active",
      }),
    ).toBe("btcpay_family");
    expect(
      resolveBillingUsagePolicyKind({
        currentPlanId: "saas_family",
        paymentMethod: "stripe",
        subscriptionStatus: "past_due",
      }),
    ).toBe("past_due");
    expect(
      resolveBillingUsagePolicyKind({
        currentPlanId: "saas_family",
        paymentMethod: "stripe",
        subscriptionStatus: "canceled",
      }),
    ).toBe("canceled");
    expect(
      resolveBillingUsagePolicyKind({
        currentPlanId: "saas_pro",
        paymentMethod: "stripe",
        subscriptionStatus: "unpaid",
      }),
    ).toBe("inactive");
    expect(
      resolveBillingUsagePolicyKind({
        currentPlanId: "saas_family",
        paymentMethod: "btcpay",
        subscriptionStatus: "paused",
      }),
    ).toBe("inactive");
  });

  it("labels canceled period end as ends, not renews", () => {
    expect(billingPeriodDateKind("canceled")).toBe("ends");
    expect(billingPeriodDateKind("signup_trial")).toBe("ends");
    expect(billingPeriodDateKind("stripe_family")).toBe("renews");
    expect(showPaidPlanChangeTimingNote("active")).toBe(true);
    expect(showPaidPlanChangeTimingNote("trialing")).toBe(true);
    expect(showPaidPlanChangeTimingNote("past_due")).toBe(false);
    expect(showPaidPlanChangeTimingNote("unpaid")).toBe(false);
  });

  it("shows a payment-failed callout for past_due and unpaid", () => {
    expect(showPaymentFailedCallout("past_due")).toBe(true);
    expect(showPaymentFailedCallout("unpaid")).toBe(true);
    expect(showPaymentFailedCallout("active")).toBe(false);
    expect(showPaymentFailedCallout("trialing")).toBe(false);
    expect(showPaymentFailedCallout(null)).toBe(false);
  });

  it("does not offer in-app switch while past due", () => {
    const cards = buildSaasPlanCards({
      currentPlanId: "saas_family",
      subscriptionsEnabled: true,
      hasActiveSubscription: true,
      subscriptionStatus: "past_due",
    });
    expect(
      cards.find((card) => card.planId === "saas_pro")?.canInAppUpgrade,
    ).toBe(false);
  });

  it("lets a signup-trial household convert to Solo or Family via checkout", () => {
    const cards = buildSaasPlanCards({
      currentPlanId: "saas_pro",
      subscriptionsEnabled: true,
      isSignupTrial: true,
    });
    const solo = cards.find((card) => card.planId === "saas_pro");
    const family = cards.find((card) => card.planId === "saas_family");
    expect(solo?.isCurrent).toBe(true);
    expect(solo?.canCheckoutUpgrade).toBe(true);
    expect(family?.canCheckoutUpgrade).toBe(true);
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
    expect(cards.find((card) => card.planId === "saas_pro")).toMatchObject({
      yearlyPriceConfigured: true,
      monthlyAmountMinor: 1299,
      yearlyAmountMinor: 9900,
    });
    expect(cards.find((card) => card.planId === "saas_family")).toMatchObject({
      yearlyPriceConfigured: false,
      monthlyAmountMinor: 1799,
      yearlyAmountMinor: null,
    });
    expect(cards.find((card) => card.planId === "saas_free")).toMatchObject({
      monthlyAmountMinor: null,
      yearlyAmountMinor: null,
    });
  });

  it("carries per-plan checkout trial days (Familie and Free stay 0)", () => {
    const cards = buildSaasPlanCards({
      currentPlanId: "saas_free",
      subscriptionsEnabled: true,
      trialDaysByPlan: { saas_pro: 34, saas_family: 0 },
    });
    expect(cards.find((card) => card.planId === "saas_pro")?.trialDays).toBe(
      34,
    );
    expect(cards.find((card) => card.planId === "saas_family")?.trialDays).toBe(
      0,
    );
    expect(cards.find((card) => card.planId === "saas_free")?.trialDays).toBe(
      0,
    );
    const noTrial = buildSaasPlanCards({
      currentPlanId: "saas_free",
      subscriptionsEnabled: true,
    });
    expect(noTrial.every((card) => card.trialDays === 0)).toBe(true);
  });

  it("marks expired comped grants inactive", () => {
    const flags = buildCompedBillingFlags({
      billingMode: "comped",
      compedUntil: "2020-01-01T00:00:00.000Z",
      compedNote: null,
      now: new Date("2026-07-01T00:00:00.000Z"),
    });
    expect(flags.isComped).toBe(false);
  });
});

describe("review checkout start dates", () => {
  it("adds trial days across month boundaries", () => {
    expect(addIsoCalendarDays("2026-08-19", 34)).toBe("2026-09-22");
    expect(addIsoCalendarDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addIsoCalendarDays("not-a-date", 34)).toBeNull();
  });

  it("defers Stripe billing after a trial, not Bitcoin or in-app", () => {
    expect(
      reviewCheckoutBilledFromYmd({
        inApp: false,
        rail: "stripe",
        trialDays: 34,
        accessStartsOn: "2026-08-19",
      }),
    ).toBe("2026-09-22");
    expect(
      reviewCheckoutBilledFromYmd({
        inApp: false,
        rail: "btcpay",
        trialDays: 34,
        accessStartsOn: "2026-08-19",
      }),
    ).toBeNull();
    expect(
      reviewCheckoutBilledFromYmd({
        inApp: false,
        rail: "choose",
        trialDays: 34,
        accessStartsOn: "2026-08-19",
      }),
    ).toBeNull();
    expect(
      reviewCheckoutBilledFromYmd({
        inApp: true,
        rail: "stripe",
        trialDays: 34,
        accessStartsOn: "2026-08-19",
      }),
    ).toBeNull();
    expect(
      reviewCheckoutBilledFromYmd({
        inApp: false,
        rail: "stripe",
        trialDays: 0,
        accessStartsOn: "2026-08-19",
      }),
    ).toBeNull();
  });
});

describe("shouldEndTrialOnPlanChange", () => {
  it("ends a running Stripe trial on Solo → Familie", () => {
    expect(
      shouldEndTrialOnPlanChange({
        subscriptionStatus: "trialing",
        currentPlanId: "saas_pro",
        targetPlan: "saas_family",
      }),
    ).toBe(true);
  });

  it("keeps paid subs and downgrades as they are", () => {
    expect(
      shouldEndTrialOnPlanChange({
        subscriptionStatus: "active",
        currentPlanId: "saas_pro",
        targetPlan: "saas_family",
      }),
    ).toBe(false);
    expect(
      shouldEndTrialOnPlanChange({
        subscriptionStatus: "trialing",
        currentPlanId: "saas_family",
        targetPlan: "saas_pro",
      }),
    ).toBe(false);
    expect(
      shouldEndTrialOnPlanChange({
        subscriptionStatus: null,
        currentPlanId: "saas_pro",
        targetPlan: "saas_family",
      }),
    ).toBe(false);
  });
});
