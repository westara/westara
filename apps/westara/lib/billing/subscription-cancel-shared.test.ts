import { describe, expect, it } from "vitest";

import {
  buildResumeSubscriptionParams,
  resolveSubscriptionCancelState,
  type StripeSubscriptionCancelFields,
} from "@/lib/billing/subscription-cancel-shared";

const PERIOD_END = Date.UTC(2026, 9, 27) / 1000; // 27 Oct 2026

function sub(
  overrides: Partial<StripeSubscriptionCancelFields> = {},
): StripeSubscriptionCancelFields {
  return {
    status: "active",
    cancel_at_period_end: false,
    cancel_at: null,
    items: { data: [{ current_period_end: PERIOD_END }] },
    ...overrides,
  };
}

describe("resolveSubscriptionCancelState (customer.subscription.updated mapping)", () => {
  it("active without cancel renews at the period end", () => {
    expect(resolveSubscriptionCancelState(sub())).toEqual({
      cancelPending: false,
      periodEnd: "2026-10-27T00:00:00.000Z",
    });
  });

  it("cancel_at_period_end=true shows as ending at the period end", () => {
    expect(
      resolveSubscriptionCancelState(
        sub({ cancel_at_period_end: true, cancel_at: PERIOD_END }),
      ),
    ).toEqual({ cancelPending: true, periodEnd: "2026-10-27T00:00:00.000Z" });
  });

  it("cancel_at date (portal 'cancel at') shows as ending on that date", () => {
    const cancelAt = Date.UTC(2026, 9, 15) / 1000;
    expect(
      resolveSubscriptionCancelState(sub({ cancel_at: cancelAt })),
    ).toEqual({ cancelPending: true, periodEnd: "2026-10-15T00:00:00.000Z" });
  });

  it("a plan change keeps the pending cancel (no silent un-cancel)", () => {
    // Stripe keeps cancel_at_period_end on items/price updates.
    const afterUpgrade = sub({ cancel_at_period_end: true });
    expect(resolveSubscriptionCancelState(afterUpgrade).cancelPending).toBe(
      true,
    );
  });

  it("ended subscriptions are not 'cancel pending'", () => {
    expect(
      resolveSubscriptionCancelState(
        sub({ status: "canceled", cancel_at_period_end: true }),
      ).cancelPending,
    ).toBe(false);
  });
});

describe("buildResumeSubscriptionParams", () => {
  it("clears cancel_at_period_end when set", () => {
    expect(
      buildResumeSubscriptionParams(
        sub({ cancel_at_period_end: true, cancel_at: PERIOD_END }),
      ),
    ).toEqual({ cancel_at_period_end: false });
  });

  it("clears a scheduled cancel_at date", () => {
    expect(
      buildResumeSubscriptionParams(sub({ cancel_at: PERIOD_END })),
    ).toEqual({ cancel_at: "" });
  });

  it("returns null when nothing is pending", () => {
    expect(buildResumeSubscriptionParams(sub())).toBeNull();
  });
});
