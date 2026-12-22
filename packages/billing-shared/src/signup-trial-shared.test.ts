import { describe, expect, it } from "vitest";

import {
  buildSaasHouseholdBillingInsert,
  CHECKOUT_TRIAL_PLAN_IDS,
  hasConsumedSignupTrial,
  isCheckoutTrialPlanId,
  isComplimentaryBillingMode,
  isSignupTrialActive,
  isSignupTrialBillingMode,
  resolveCheckoutTrialDays,
  SIGNUP_TRIAL_BILLING_MODE,
  SIGNUP_TRIAL_NOTE,
  SIGNUP_TRIAL_PLAN_ID,
  SIGNUP_TRIAL_SUBSCRIPTION_STATUS,
  signupTrialDaysRemaining,
  signupTrialEndsAt,
  stripeSubscriptionHadTrial,
  stripeSubscriptionsIncludeTrial,
} from "./signup-trial-shared";

describe("signup trial billing mode", () => {
  it("detects product trial vs Stripe / comped", () => {
    expect(isSignupTrialBillingMode("trial")).toBe(true);
    expect(isSignupTrialBillingMode("comped")).toBe(false);
    expect(isSignupTrialBillingMode("subscription")).toBe(false);
    expect(isComplimentaryBillingMode("trial")).toBe(true);
    expect(isComplimentaryBillingMode("comped")).toBe(true);
    expect(isComplimentaryBillingMode("none")).toBe(false);
  });

  it("treats missing until as still active", () => {
    expect(isSignupTrialActive({ billingMode: "trial", until: null })).toBe(
      true,
    );
  });

  it("expires when until is in the past", () => {
    expect(
      isSignupTrialActive({
        billingMode: "trial",
        until: "2020-01-01T00:00:00.000Z",
        now: new Date("2026-07-01T00:00:00.000Z"),
      }),
    ).toBe(false);
    expect(
      isSignupTrialActive({
        billingMode: "trial",
        until: "2026-08-01T00:00:00.000Z",
        now: new Date("2026-07-01T00:00:00.000Z"),
      }),
    ).toBe(true);
  });
});

describe("buildSaasHouseholdBillingInsert", () => {
  it("grants Solo trial when trial days > 0", () => {
    const now = new Date("2026-01-01T12:00:00.000Z");
    const row = buildSaasHouseholdBillingInsert({ trialDays: 34, now });
    expect(row.planId).toBe(SIGNUP_TRIAL_PLAN_ID);
    expect(row.billingMode).toBe(SIGNUP_TRIAL_BILLING_MODE);
    expect(row.subscriptionStatus).toBe(SIGNUP_TRIAL_SUBSCRIPTION_STATUS);
    expect(row.compedNote).toBe(SIGNUP_TRIAL_NOTE);
    expect(row.signupTrialUsedAt).toEqual(now);
    expect(row.compedUntil).toEqual(signupTrialEndsAt(now, 34));
    expect(row.compedUntil?.toISOString()).toBe("2026-02-04T12:00:00.000Z");
  });

  it("starts on Kostenlos when trial days is 0", () => {
    const row = buildSaasHouseholdBillingInsert({ trialDays: 0 });
    expect(row.planId).toBe("saas_free");
    expect(row.billingMode).toBe("subscription");
    expect(row.subscriptionStatus).toBeNull();
    expect(row.compedUntil).toBeNull();
    expect(row.signupTrialUsedAt).toBeNull();
  });
});

describe("resolveCheckoutTrialDays", () => {
  it("gives an eligible Solo checkout the configured days", () => {
    expect(
      resolveCheckoutTrialDays({
        targetPlanId: "saas_pro",
        configuredTrialDays: 34,
      }),
    ).toBe(34);
    expect(
      resolveCheckoutTrialDays({
        targetPlanId: "saas_pro",
        configuredTrialDays: 0,
      }),
    ).toBe(0);
  });

  it("gives Familie no trial (monthly and yearly share the plan id)", () => {
    expect(
      resolveCheckoutTrialDays({
        targetPlanId: "saas_family",
        configuredTrialDays: 34,
      }),
    ).toBe(0);
  });

  it("ignores an Ops offer override on Familie", () => {
    expect(
      resolveCheckoutTrialDays({
        targetPlanId: "saas_family",
        configuredTrialDays: 34,
        offerOverride: 14,
      }),
    ).toBe(0);
  });

  it("gives unknown or missing plan ids no trial (allowlist)", () => {
    for (const targetPlanId of [
      "saas_free",
      "sovereign_full",
      "sovereign_supporter",
      "saas_pro_yearly",
      "",
      null,
      undefined,
    ]) {
      expect(
        resolveCheckoutTrialDays({
          targetPlanId,
          configuredTrialDays: 34,
          offerOverride: 14,
        }),
      ).toBe(0);
    }
  });

  it("does not stack on an active or consumed signup trial", () => {
    expect(
      resolveCheckoutTrialDays({
        targetPlanId: "saas_pro",
        configuredTrialDays: 34,
        isSignupTrialActive: true,
      }),
    ).toBe(0);
    expect(
      resolveCheckoutTrialDays({
        targetPlanId: "saas_pro",
        configuredTrialDays: 34,
        offerOverride: 14,
        signupTrialConsumed: true,
      }),
    ).toBe(0);
  });

  it("gives no second trial after an earlier Stripe trial", () => {
    expect(
      resolveCheckoutTrialDays({
        targetPlanId: "saas_pro",
        configuredTrialDays: 34,
        offerOverride: 14,
        hadStripeTrial: true,
      }),
    ).toBe(0);
  });

  it("uses the offer override on an eligible Solo checkout", () => {
    expect(
      resolveCheckoutTrialDays({
        targetPlanId: "saas_pro",
        configuredTrialDays: 34,
        offerOverride: 14,
      }),
    ).toBe(14);
    expect(
      resolveCheckoutTrialDays({
        targetPlanId: "saas_pro",
        configuredTrialDays: 34,
        offerOverride: 0,
      }),
    ).toBe(0);
  });
});

describe("checkout trial plan allowlist", () => {
  it("is Solo only", () => {
    expect(CHECKOUT_TRIAL_PLAN_IDS).toEqual(["saas_pro"]);
    expect(isCheckoutTrialPlanId("saas_pro")).toBe(true);
    expect(isCheckoutTrialPlanId("saas_family")).toBe(false);
    expect(isCheckoutTrialPlanId(null)).toBe(false);
  });
});

describe("Stripe trial history", () => {
  it("detects a subscription created with a trial", () => {
    expect(stripeSubscriptionHadTrial({ trial_start: 1, trial_end: 2 })).toBe(
      true,
    );
    expect(stripeSubscriptionHadTrial({ trial_end: 2 })).toBe(true);
    expect(
      stripeSubscriptionHadTrial({ trial_start: null, trial_end: null }),
    ).toBe(false);
    expect(stripeSubscriptionHadTrial(null)).toBe(false);
  });

  it("is true when any past subscription had a trial", () => {
    expect(stripeSubscriptionsIncludeTrial([])).toBe(false);
    expect(
      stripeSubscriptionsIncludeTrial([
        { trial_start: null, trial_end: null },
        { trial_start: 1, trial_end: 2 },
      ]),
    ).toBe(true);
  });
});

describe("signupTrialDaysRemaining", () => {
  it("ceils remaining calendar days and floors at 0", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    expect(signupTrialDaysRemaining("2026-01-02T00:00:00.000Z", now)).toBe(1);
    expect(signupTrialDaysRemaining("2026-02-04T12:00:00.000Z", now)).toBe(35);
    expect(signupTrialDaysRemaining("2025-12-01T00:00:00.000Z", now)).toBe(0);
    expect(signupTrialDaysRemaining(null, now)).toBeNull();
  });
});

describe("hasConsumedSignupTrial", () => {
  it("is true once used_at is a real timestamp", () => {
    expect(hasConsumedSignupTrial(null)).toBe(false);
    expect(hasConsumedSignupTrial("2026-01-01T00:00:00.000Z")).toBe(true);
  });
});
