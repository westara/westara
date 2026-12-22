import { beforeEach, describe, expect, it, vi } from "vitest";

const cancel = vi.hoisted(() => vi.fn());
const billing = vi.hoisted(() => ({
  stripeSubscriptionId: "sub_live" as string | null,
  stripeSubscriptionIdSandbox: null as string | null,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}));
vi.mock("@/lib/billing/stripe-mode", async () => {
  const shared = await vi.importActual<
    typeof import("@/lib/billing/stripe-mode-shared")
  >("@/lib/billing/stripe-mode-shared");
  return {
    resolveStripeAccountMode: async () => "live",
    StripeModeConfigError: shared.StripeModeConfigError,
    StripeModeNotConfiguredError: shared.StripeModeNotConfiguredError,
  };
});
vi.mock("@/lib/billing/stripe-client", () => ({
  getStripeClient: () => ({
    subscriptions: { cancel },
  }),
  runWithStripeAccountMode: async (_mode: string, fn: () => Promise<unknown>) =>
    fn(),
}));
vi.mock("@/lib/db", () => ({
  withServiceDb: async (fn: (db: unknown) => Promise<unknown>) =>
    fn({
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [billing],
          }),
        }),
      }),
    }),
}));

import { cancelHouseholdStripeSubscription } from "@/lib/billing/cancel-household-subscription";
import { StripeModeConfigError } from "@/lib/billing/stripe-mode";

describe("cancelHouseholdStripeSubscription", () => {
  beforeEach(() => {
    cancel.mockReset();
    billing.stripeSubscriptionId = "sub_live";
    billing.stripeSubscriptionIdSandbox = null;
  });

  it("refuses household delete when that mode has no secret", async () => {
    cancel.mockRejectedValueOnce(
      new StripeModeConfigError("live", ["secretKey"]),
    );
    await expect(cancelHouseholdStripeSubscription("hh_1")).rejects.toThrow(
      "Could not cancel the active subscription. Use Manage Billing to cancel first.",
    );
  });

  it("continues when the subscription is already gone", async () => {
    cancel.mockRejectedValueOnce({ code: "resource_missing" });
    await expect(
      cancelHouseholdStripeSubscription("hh_1"),
    ).resolves.toBeUndefined();
  });
});
