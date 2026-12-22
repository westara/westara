import { describe, expect, it } from "vitest";

import { nextPaymentFromStripeSubscription } from "./subscriptions-shared";

const PERIOD_END = 1_791_798_700;

function source(
  patch: Record<string, unknown> = {},
): Parameters<typeof nextPaymentFromStripeSubscription>[0] {
  return {
    status: "active",
    cancel_at_period_end: false,
    items: {
      data: [
        {
          quantity: 1,
          current_period_end: PERIOD_END,
          price: { unit_amount: 1299, currency: "eur" },
        },
      ],
    },
    ...patch,
  };
}

describe("nextPaymentFromStripeSubscription", () => {
  it("prices the first item in minor units", () => {
    expect(nextPaymentFromStripeSubscription(source())).toEqual({
      amountMinor: 1299,
      currency: "EUR",
      periodEnd: new Date(PERIOD_END * 1000).toISOString(),
    });
  });

  it("multiplies by quantity", () => {
    const row = source();
    const item = row?.items?.data?.[0];
    if (item) item.quantity = 2;
    expect(nextPaymentFromStripeSubscription(row)?.amountMinor).toBe(2598);
  });

  it("returns null when the subscription will not renew or the amount is unknown", () => {
    expect(
      nextPaymentFromStripeSubscription(source({ cancel_at_period_end: true })),
    ).toBeNull();
    expect(
      nextPaymentFromStripeSubscription(source({ status: "canceled" })),
    ).toBeNull();
    expect(nextPaymentFromStripeSubscription(null)).toBeNull();
    expect(nextPaymentFromStripeSubscription(undefined)).toBeNull();
    const missing = source();
    const item = missing?.items?.data?.[0];
    if (item?.price) item.price.unit_amount = null;
    expect(nextPaymentFromStripeSubscription(missing)).toBeNull();
  });

  it("hides the charge when cancel_at falls on or before the period end", () => {
    expect(
      nextPaymentFromStripeSubscription(source({ cancel_at: PERIOD_END })),
    ).toBeNull();
    expect(
      nextPaymentFromStripeSubscription(source({ cancel_at: PERIOD_END - 1 })),
    ).toBeNull();
    expect(
      nextPaymentFromStripeSubscription(source({ cancel_at: PERIOD_END + 1 }))
        ?.amountMinor,
    ).toBe(1299);
  });
});
