import { beforeEach, describe, expect, it, vi } from "vitest";

const update = vi.hoisted(() => vi.fn());
const cancel = vi.hoisted(() => vi.fn());
const modeRan = vi.hoisted(() => ({ value: "" }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/logger", () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/lib/billing/stripe-client", () => ({
  getStripeClient: () => ({
    subscriptions: { retrieve: vi.fn(), update, cancel },
    invoices: { list: vi.fn() },
    creditNotes: { create: vi.fn() },
  }),
  runWithStripeAccountMode: async (
    mode: string,
    fn: () => Promise<unknown>,
  ) => {
    modeRan.value = mode;
    return fn();
  },
}));

import {
  contractEmailStripeIds,
  settleCompanionStripeSubscription,
} from "@/lib/billing/contract-request-companion";
import { StripeModeConfigError } from "@/lib/billing/stripe-mode-shared";

describe("contractEmailStripeIds", () => {
  it("uses the live id and keeps the sandbox id as the companion", () => {
    expect(
      contractEmailStripeIds({
        mode: "live",
        stripeSubscriptionId: "sub_live",
        stripeSubscriptionIdSandbox: "sub_sand",
      }),
    ).toEqual({
      stripeSubscriptionId: "sub_live",
      companionStripeSubscriptionId: "sub_sand",
      companionStripeMode: "sandbox",
    });
  });

  it("uses the sandbox id when that account is active", () => {
    expect(
      contractEmailStripeIds({
        mode: "sandbox",
        stripeSubscriptionId: "sub_live",
        stripeSubscriptionIdSandbox: "sub_sand",
      }),
    ).toEqual({
      stripeSubscriptionId: "sub_sand",
      companionStripeSubscriptionId: "sub_live",
      companionStripeMode: "live",
    });
  });

  it("picks no Stripe id when the account mode is unset", () => {
    expect(
      contractEmailStripeIds({
        mode: null,
        stripeSubscriptionId: "sub_live",
        stripeSubscriptionIdSandbox: "sub_sand",
      }),
    ).toEqual({
      stripeSubscriptionId: null,
      companionStripeSubscriptionId: null,
      companionStripeMode: null,
    });
  });
});

describe("settleCompanionStripeSubscription", () => {
  beforeEach(() => {
    update.mockReset();
    cancel.mockReset();
    modeRan.value = "";
    update.mockResolvedValue({
      id: "sub_sand",
      items: { data: [{}] },
    });
  });

  it("cancels the companion inside its own account mode", async () => {
    const result = await settleCompanionStripeSubscription({
      requestId: "req_1",
      action: "set_cancel_at_period_end",
      subscriptionId: "sub_sand",
      mode: "sandbox",
      cancelAt: null,
    });
    expect(result).toEqual({ ok: true });
    expect(modeRan.value).toBe("sandbox");
    expect(update).toHaveBeenCalledWith(
      "sub_sand",
      expect.objectContaining({ cancel_at_period_end: true }),
      {
        idempotencyKey:
          "contract-request:req_1:companion_set_cancel_at_period_end",
      },
    );
  });

  it("treats a missing companion subscription as already gone", async () => {
    update.mockRejectedValueOnce({ code: "resource_missing" });
    const result = await settleCompanionStripeSubscription({
      requestId: "req_1",
      action: "set_cancel_at_period_end",
      subscriptionId: "sub_sand",
      mode: "sandbox",
      cancelAt: null,
    });
    expect(result).toEqual({ ok: true });
  });

  it("does not report success when the companion mode has no secret", async () => {
    cancel.mockRejectedValueOnce(
      new StripeModeConfigError("sandbox", ["secretKey"]),
    );
    const result = await settleCompanionStripeSubscription({
      requestId: "req_1",
      action: "cancel_immediately",
      subscriptionId: "sub_sand",
      mode: "sandbox",
      cancelAt: null,
    });
    expect(result).toEqual({ ok: false });
  });
});
