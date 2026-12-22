import { beforeEach, describe, expect, it, vi } from "vitest";

const rows = vi.hoisted(() => ({ value: [] as unknown[] }));
const resolveMode = vi.hoisted(() => vi.fn());
const { StripeModeNotConfiguredError } = vi.hoisted(() => {
  class StripeModeNotConfiguredError extends Error {
    readonly code = "STRIPE_MODE_NOT_CONFIGURED" as const;

    constructor() {
      super("STRIPE_MODE_NOT_CONFIGURED");
      this.name = "StripeModeNotConfiguredError";
    }
  }
  return { StripeModeNotConfiguredError };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({
  withServiceDb: async (fn: (db: unknown) => Promise<unknown>) =>
    fn({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => rows.value,
          }),
        }),
      }),
    }),
}));
vi.mock("@/lib/billing/stripe-mode", () => ({
  resolveStripeAccountMode: () => resolveMode(),
  StripeModeNotConfiguredError,
}));

import { loadSaasBillingRow } from "@/lib/billing/load-saas-billing-row";

function billingRow() {
  return {
    planId: "saas_pro",
    billingMode: "stripe",
    compedUntil: null,
    compedNote: null,
    signupTrialUsedAt: null,
    stripeCustomerId: "cus_live",
    stripeSubscriptionId: "sub_live",
    stripeCustomerIdSandbox: "cus_sand",
    stripeSubscriptionIdSandbox: "sub_sand",
    subscriptionStatus: "active",
    currentPeriodEnd: new Date("2026-12-01T00:00:00.000Z"),
    paymentMethod: "stripe",
    btcpayInvoiceId: null,
  };
}

describe("loadSaasBillingRow", () => {
  beforeEach(() => {
    rows.value = [billingRow()];
    resolveMode.mockReset();
  });

  it("reads only the sandbox ids when the mode is sandbox", async () => {
    resolveMode.mockResolvedValue("sandbox");
    const row = await loadSaasBillingRow("hh_1");
    expect(row).toMatchObject({
      planId: "saas_pro",
      stripeAccountMode: "sandbox",
      stripeCustomerId: "cus_sand",
      stripeSubscriptionId: "sub_sand",
    });
  });

  it("reads only the live ids when the mode is live", async () => {
    resolveMode.mockResolvedValue("live");
    const row = await loadSaasBillingRow("hh_1");
    expect(row).toMatchObject({
      stripeAccountMode: "live",
      stripeCustomerId: "cus_live",
      stripeSubscriptionId: "sub_live",
    });
  });

  it("keeps the plan and leaves both Stripe id columns unread when mode is unset", async () => {
    resolveMode.mockRejectedValue(new StripeModeNotConfiguredError());
    const row = await loadSaasBillingRow("hh_1", {
      allowUnsetStripeMode: true,
    });
    expect(row).toMatchObject({
      planId: "saas_pro",
      subscriptionStatus: "active",
      paymentMethod: "stripe",
      stripeAccountMode: null,
      stripeCustomerId: null,
      stripeSubscriptionId: null,
    });
    expect(JSON.stringify(row)).not.toContain("cus_live");
    expect(JSON.stringify(row)).not.toContain("cus_sand");
    expect(JSON.stringify(row)).not.toContain("sub_live");
    expect(JSON.stringify(row)).not.toContain("sub_sand");
  });

  it("still throws for callers that must not continue without a mode", async () => {
    resolveMode.mockRejectedValue(new StripeModeNotConfiguredError());
    await expect(loadSaasBillingRow("hh_1")).rejects.toBeInstanceOf(
      StripeModeNotConfiguredError,
    );
  });
});
