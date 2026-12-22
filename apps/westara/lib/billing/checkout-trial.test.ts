import { beforeEach, describe, expect, it, vi } from "vitest";

const returningRows = vi.hoisted(() => ({
  value: [] as { householdId: string }[],
}));
const setCalls = vi.hoisted(() => [] as Record<string, unknown>[]);
const whereCalls = vi.hoisted(() => [] as unknown[]);
const subscriptionsList = vi.hoisted(() => vi.fn());
const trialDays = vi.hoisted(() => ({ value: 34 }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/billing/config", () => ({
  getSaasTrialDays: () => trialDays.value,
}));
vi.mock("@/lib/billing/stripe-client", () => ({
  getStripeClient: () => ({ subscriptions: { list: subscriptionsList } }),
}));
vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("@/lib/billing/stripe-mode", () => ({
  resolveStripeAccountMode: async () => "sandbox" as const,
  readStripeAccountMode: () => "sandbox" as const,
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  ensurePlatformRuntimeSettingsLoaded: async () => ({
    billing: { stripeMode: "sandbox" as const },
  }),
  peekPlatformRuntimeSettings: () => ({
    billing: { stripeMode: "sandbox" as const },
  }),
}));
vi.mock("@/lib/db", () => ({
  withServiceDb: async (fn: (db: unknown) => Promise<unknown>) =>
    fn({
      update: () => ({
        set: (values: Record<string, unknown>) => {
          setCalls.push(values);
          return {
            where: (clause: unknown) => {
              whereCalls.push(clause);
              return { returning: async () => returningRows.value };
            },
          };
        },
      }),
    }),
}));

import {
  computeCheckoutTrialDays,
  markHouseholdTrialUsed,
  stripeCustomerHadTrial,
} from "@/lib/billing/checkout-trial";
import { logger } from "@/lib/logger";

describe("markHouseholdTrialUsed", () => {
  beforeEach(() => {
    setCalls.length = 0;
    whereCalls.length = 0;
    vi.mocked(logger.info).mockClear();
  });

  it("sets signup_trial_used_at only (no plan / status / trial changes)", async () => {
    returningRows.value = [{ householdId: "hh_1" }];
    const at = new Date("2026-10-01T08:00:00.000Z");
    await expect(
      markHouseholdTrialUsed("hh_1", "stripe_checkout_trial", at),
    ).resolves.toBe(true);
    expect(setCalls).toEqual([{ signupTrialUsedAt: at, updatedAt: at }]);
    expect(whereCalls).toHaveLength(1);
    expect(logger.info).toHaveBeenCalledWith("billing.trial.marked_used", {
      householdId: "hh_1",
      reason: "stripe_checkout_trial",
    });
  });

  it("is a no-op when the household is already marked (fill-only)", async () => {
    returningRows.value = [];
    await expect(
      markHouseholdTrialUsed("hh_1", "stripe_trial_history"),
    ).resolves.toBe(false);
    expect(logger.info).not.toHaveBeenCalled();
  });
});

describe("stripeCustomerHadTrial", () => {
  it("checks every past subscription of the customer", async () => {
    subscriptionsList.mockResolvedValueOnce({
      data: [
        { status: "canceled", trial_start: 1, trial_end: 2 },
        { status: "canceled", trial_start: null, trial_end: null },
      ],
    });
    await expect(stripeCustomerHadTrial("cus_1")).resolves.toBe(true);
    expect(subscriptionsList).toHaveBeenCalledWith({
      customer: "cus_1",
      status: "all",
      limit: 100,
    });
    subscriptionsList.mockResolvedValueOnce({
      data: [{ status: "canceled", trial_start: null, trial_end: null }],
    });
    await expect(stripeCustomerHadTrial("cus_1")).resolves.toBe(false);
  });
});

describe("computeCheckoutTrialDays", () => {
  const base = {
    signupTrialUsedAt: null,
    isSignupTrialActive: false,
    hadStripeTrial: false,
  };

  it("reads the configured (Ops) days for Solo only", () => {
    trialDays.value = 21;
    expect(
      computeCheckoutTrialDays({ ...base, targetPlanId: "saas_pro" }),
    ).toBe(21);
    expect(
      computeCheckoutTrialDays({ ...base, targetPlanId: "saas_family" }),
    ).toBe(0);
    trialDays.value = 34;
  });

  it("treats signup_trial_used_at as the one-per-household marker", () => {
    expect(
      computeCheckoutTrialDays({
        ...base,
        targetPlanId: "saas_pro",
        signupTrialUsedAt: new Date("2026-09-01T00:00:00.000Z"),
      }),
    ).toBe(0);
  });
});
