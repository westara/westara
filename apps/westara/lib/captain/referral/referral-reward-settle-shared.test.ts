import { describe, expect, it } from "vitest";

import {
  referralFirstPaymentInWindow,
  referralMonthCreditCents,
  referralRewardHoldEnds,
  referralRewardSideDecision,
} from "./referral-reward-settle-shared";

const signedUp = new Date("2026-01-01T00:00:00.000Z");

describe("referral reward settle rules", () => {
  it("accepts a payment inside 90 days and refuses a later one", () => {
    expect(
      referralFirstPaymentInWindow(
        signedUp,
        new Date("2026-03-31T00:00:00.000Z"),
      ),
    ).toBe(true);
    expect(
      referralFirstPaymentInWindow(
        signedUp,
        new Date("2026-04-02T00:00:00.000Z"),
      ),
    ).toBe(false);
  });

  it("holds the credit for 14 days and while the plan is still free", () => {
    const paidAt = new Date("2026-02-01T00:00:00.000Z");
    expect(referralRewardHoldEnds(paidAt).toISOString()).toBe(
      "2026-02-15T00:00:00.000Z",
    );
    expect(
      referralRewardSideDecision({
        now: new Date("2026-02-10T00:00:00.000Z"),
        paidAt,
        skipped: false,
        grantedAt: null,
        pendingPlan: false,
      }),
    ).toBe("hold");
    expect(
      referralRewardSideDecision({
        now: new Date("2026-02-16T00:00:00.000Z"),
        paidAt,
        skipped: false,
        grantedAt: null,
        pendingPlan: true,
      }),
    ).toBe("hold");
    expect(
      referralRewardSideDecision({
        now: new Date("2026-02-16T00:00:00.000Z"),
        paidAt,
        skipped: false,
        grantedAt: null,
        pendingPlan: false,
      }),
    ).toBe("grant");
  });

  it("prices one month from the plan", () => {
    expect(referralMonthCreditCents("saas_pro")).toBe(1299);
    expect(referralMonthCreditCents("saas_family")).toBe(1799);
    expect(referralMonthCreditCents("saas_free")).toBeNull();
  });
});
