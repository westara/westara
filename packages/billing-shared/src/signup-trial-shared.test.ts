import { describe, expect, it } from "vitest";

import {
  buildSaasHouseholdBillingInsert,
  CHECKOUT_TRIAL_PLAN_IDS,
  formatSignupTrialUntilLabel,
  hasConsumedSignupTrial,
  isCheckoutTrialPlanId,
  isComplimentaryBillingMode,
  isSignupTrialActive,
  isSignupTrialBillingMode,
  isSignupTrialReminderDue,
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
  const start = new Date("2026-01-01T12:00:00.000Z");
  const endsAt = signupTrialEndsAt(start, 34);
  const onDay = (day: number) => signupTrialEndsAt(start, day);

  it("counts Berlin calendar days from signup to the last day", () => {
    expect(signupTrialDaysRemaining(endsAt, start)).toBe(34);
    expect(signupTrialDaysRemaining(endsAt, onDay(1))).toBe(33);
    expect(signupTrialDaysRemaining(endsAt, onDay(26))).toBe(8);
    expect(signupTrialDaysRemaining(endsAt, onDay(27))).toBe(7);
    expect(signupTrialDaysRemaining(endsAt, onDay(33))).toBe(1);
    expect(
      signupTrialDaysRemaining(endsAt, new Date("2026-02-04T08:00:00.000Z")),
    ).toBe(0);
  });

  it("never goes below 0 after expiry, and is null without an end", () => {
    expect(signupTrialDaysRemaining(endsAt, onDay(40))).toBe(0);
    expect(signupTrialDaysRemaining(null, start)).toBeNull();
    expect(signupTrialDaysRemaining("not a date", start)).toBeNull();
  });

  it("turns at Berlin midnight, not at UTC midnight", () => {
    const end = "2026-02-04T12:00:00.000Z";
    // 23:59 and 00:00 in Berlin (CET), one minute apart.
    expect(
      signupTrialDaysRemaining(end, new Date("2026-02-02T22:59:00.000Z")),
    ).toBe(2);
    expect(
      signupTrialDaysRemaining(end, new Date("2026-02-02T23:00:00.000Z")),
    ).toBe(1);
  });

  it("does not drift across the switch to summer time", () => {
    expect(
      signupTrialDaysRemaining(
        "2026-04-02T22:30:00.000Z",
        new Date("2026-03-27T22:30:00.000Z"),
      ),
    ).toBe(7);
  });
});

describe("isSignupTrialReminderDue", () => {
  const start = new Date("2026-01-01T12:00:00.000Z");
  const endsAt = signupTrialEndsAt(start, 34).toISOString();
  const due = (day: number, billingMode = "trial") =>
    isSignupTrialReminderDue({
      billingMode,
      endsAt,
      now: signupTrialEndsAt(start, day),
    });

  it("starts on Day 27 and stops when the trial ends", () => {
    expect(due(0)).toBe(false);
    expect(due(26)).toBe(false);
    expect(due(27)).toBe(true);
    expect(due(33)).toBe(true);
    expect(
      isSignupTrialReminderDue({
        billingMode: "trial",
        endsAt,
        now: new Date("2026-02-04T08:00:00.000Z"),
      }),
    ).toBe(true);
    expect(due(34)).toBe(false);
    expect(due(35)).toBe(false);
  });

  it("stays away from paid, free and comped households", () => {
    for (const mode of ["subscription", "none", "comped"]) {
      expect(due(30, mode)).toBe(false);
    }
    expect(
      isSignupTrialReminderDue({ billingMode: "trial", endsAt: null }),
    ).toBe(false);
  });
});

describe("formatSignupTrialUntilLabel", () => {
  it("names the Berlin day the count runs to", () => {
    expect(
      formatSignupTrialUntilLabel("2026-02-03T23:30:00.000Z", "en-GB"),
    ).toBe("4 Feb 2026");
  });
});

describe("hasConsumedSignupTrial", () => {
  it("is true once used_at is a real timestamp", () => {
    expect(hasConsumedSignupTrial(null)).toBe(false);
    expect(hasConsumedSignupTrial("2026-01-01T00:00:00.000Z")).toBe(true);
  });
});
