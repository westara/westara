import { beforeEach, describe, expect, it, vi } from "vitest";

const mode = vi.hoisted(() => ({
  value: "live" as "live" | "sandbox" | "missing",
}));
const retrieve = vi.hoisted(() => vi.fn());
const getStripeClient = vi.hoisted(() => vi.fn());
const withServiceDbMock = vi.hoisted(() => vi.fn());
const getPrimaryHouseholdForUser = vi.hoisted(() => vi.fn());
const billingRow = vi.hoisted(() => ({
  value: {
    planId: "saas_pro",
    paymentMethod: "stripe",
    stripeSubscriptionId: "sub_live",
    stripeSubscriptionIdSandbox: "sub_test",
  } as {
    planId: string;
    paymentMethod: string | null;
    stripeSubscriptionId: string | null;
    stripeSubscriptionIdSandbox: string | null;
  } | null,
}));

vi.mock("server-only", () => ({}));

vi.mock("@/lib/billing/stripe-mode", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/billing/stripe-mode")
  >("@/lib/billing/stripe-mode");
  return {
    ...actual,
    resolveStripeAccountMode: async () => {
      if (mode.value === "missing") throw new actual.StripeModeNotLoadedError();
      return mode.value;
    },
  };
});

vi.mock("@/lib/billing/config", () => ({
  isStripeConfigured: () => true,
}));

vi.mock("@/lib/billing/stripe-client", () => ({
  getStripeClient: () => getStripeClient(),
}));

vi.mock("@/lib/entitlements/household", () => ({
  getPrimaryHouseholdForUser: (...args: unknown[]) =>
    getPrimaryHouseholdForUser(...args),
}));

vi.mock("@/lib/db", () => ({
  withServiceDb: (fn: (db: unknown) => Promise<unknown>) =>
    withServiceDbMock(fn),
}));

vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import {
  ContractWindowUnavailableError,
  resolveContractWindowForUser as resolve,
  resolveContractWindowForUser,
} from "@/lib/billing/contract-window";
import { StripeModeNotLoadedError } from "@/lib/billing/stripe-mode";

function fakeDb() {
  return {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => (billingRow.value ? [billingRow.value] : []),
        }),
      }),
    }),
  };
}

describe("resolveContractWindowForUser", () => {
  beforeEach(() => {
    mode.value = "live";
    retrieve.mockReset();
    retrieve.mockResolvedValue({
      id: "sub",
      status: "active",
      start_date: 1_700_000_000,
      items: { data: [] },
    });
    getStripeClient.mockReset();
    getStripeClient.mockReturnValue({
      subscriptions: { retrieve },
    });
    getPrimaryHouseholdForUser.mockReset();
    getPrimaryHouseholdForUser.mockResolvedValue({
      id: "hh_1",
      role: "owner",
    });
    billingRow.value = {
      planId: "saas_pro",
      paymentMethod: "stripe",
      stripeSubscriptionId: "sub_live",
      stripeSubscriptionIdSandbox: "sub_test",
    };
    withServiceDbMock.mockReset();
    withServiceDbMock.mockImplementation(async (fn) => fn(fakeDb()));
  });

  it("retrieves the live subscription id in live mode", async () => {
    mode.value = "live";
    const snapshot = await resolveContractWindowForUser("user_1");
    expect(retrieve).toHaveBeenCalledWith("sub_live");
    expect(snapshot.hasPaidContract).toBe(true);
  });

  it("retrieves the sandbox subscription id in test mode", async () => {
    mode.value = "sandbox";
    await resolveContractWindowForUser("user_1");
    expect(retrieve).toHaveBeenCalledWith("sub_test");
    expect(retrieve).not.toHaveBeenCalledWith("sub_live");
  });

  it("returns unknown (200) for a Day-0 trial household without calling Stripe mode", async () => {
    mode.value = "missing";
    billingRow.value = {
      planId: "saas_pro",
      paymentMethod: null,
      stripeSubscriptionId: null,
      stripeSubscriptionIdSandbox: null,
    };
    const snapshot = await resolveContractWindowForUser("user_1");
    expect(snapshot).toEqual({
      hasPaidContract: false,
      status: "unknown",
      endsAt: null,
    });
    expect(getStripeClient).not.toHaveBeenCalled();
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("returns unknown (200) for a Free household without a contract", async () => {
    mode.value = "missing";
    billingRow.value = {
      planId: "saas_free",
      paymentMethod: null,
      stripeSubscriptionId: null,
      stripeSubscriptionIdSandbox: null,
    };
    const snapshot = await resolveContractWindowForUser("user_1");
    expect(snapshot).toEqual({
      hasPaidContract: false,
      status: "unknown",
      endsAt: null,
    });
    expect(getStripeClient).not.toHaveBeenCalled();
  });

  it("fails closed when a Stripe subscription exists, Stripe mode is missing, and does not call Stripe", async () => {
    mode.value = "missing";
    await expect(resolveContractWindowForUser("user_1")).rejects.toBeInstanceOf(
      StripeModeNotLoadedError,
    );
    expect(getStripeClient).not.toHaveBeenCalled();
    expect(retrieve).not.toHaveBeenCalled();
  });

  it("throws ContractWindowUnavailableError when a read fails", async () => {
    getPrimaryHouseholdForUser.mockRejectedValue(new Error("db down"));
    await expect(resolve("user_1")).rejects.toBeInstanceOf(
      ContractWindowUnavailableError,
    );
  });
});
