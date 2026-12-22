import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const customersCreate = vi.hoisted(() => vi.fn());
const stored = vi.hoisted(() => ({
  customerId: null as string | null,
  sandboxCustomerId: null as string | null,
}));
const updates = vi.hoisted(() => [] as unknown[]);
const lockCalls = vi.hoisted(() => ({ count: 0 }));

const stripeMode = vi.hoisted(() => ({ value: "live" as "live" | "sandbox" }));

vi.mock("@/lib/billing/stripe-client", () => ({
  getStripeClient: () => ({ customers: { create: customersCreate } }),
  stripeIdMode: () => stripeMode.value,
}));
vi.mock("@/lib/billing/stripe-mode", () => ({
  resolveStripeAccountMode: async () => stripeMode.value,
}));
vi.mock("@/lib/db", () => ({
  withServiceDb: async (fn: (db: unknown) => Promise<unknown>) => {
    const tx = {
      execute: async () => {
        lockCalls.count += 1;
      },
      select: () => ({
        from: () => ({
          where: () => ({
            limit: async () => [
              {
                stripeCustomerId: stored.customerId,
                stripeCustomerIdSandbox: stored.sandboxCustomerId,
              },
            ],
          }),
        }),
      }),
      update: () => ({
        set: (values: unknown) => ({
          where: async () => {
            updates.push(values);
          },
        }),
      }),
    };
    return fn({ transaction: (cb: (t: unknown) => unknown) => cb(tx) });
  },
}));

import {
  buildStripeIdempotencyKey,
  ensureStripeCustomerForHousehold,
  STRIPE_IDEMPOTENCY_BUCKET_MS,
} from "@/lib/billing/stripe-customer";

describe("ensureStripeCustomerForHousehold", () => {
  beforeEach(() => {
    customersCreate.mockReset();
    updates.length = 0;
    lockCalls.count = 0;
    stripeMode.value = "live";
    stored.customerId = null;
    stored.sandboxCustomerId = null;
  });

  it("returns the stored customer under the lock without creating", async () => {
    stored.customerId = "cus_existing";
    const id = await ensureStripeCustomerForHousehold({
      householdId: "hh_1",
      userId: "u_1",
      email: "a@b.test",
    });
    expect(id).toBe("cus_existing");
    expect(lockCalls.count).toBe(1);
    expect(customersCreate).not.toHaveBeenCalled();
  });

  it("creates with an idempotency key and persists the new customer", async () => {
    stored.customerId = null;
    customersCreate.mockResolvedValueOnce({ id: "cus_new" });
    const id = await ensureStripeCustomerForHousehold({
      householdId: "hh_1",
      userId: "u_1",
      email: "a@b.test",
    });
    expect(id).toBe("cus_new");
    const [params, options] = customersCreate.mock.calls[0] ?? [];
    expect(params).toMatchObject({
      email: "a@b.test",
      metadata: { household_id: "hh_1", deployment: "saas" },
    });
    expect(options.idempotencyKey).toMatch(/^saas-customer:hh_1:/);
    expect(updates).toEqual([
      expect.objectContaining({ stripeCustomerId: "cus_new" }),
    ]);
  });

  it("does not reuse a live customer while the mode is sandbox", async () => {
    stripeMode.value = "sandbox";
    stored.customerId = "cus_live";
    stored.sandboxCustomerId = null;
    customersCreate.mockResolvedValueOnce({ id: "cus_test" });
    const id = await ensureStripeCustomerForHousehold({
      householdId: "hh_1",
      userId: "u_1",
      email: "e2e-owner@example.com",
    });
    expect(id).toBe("cus_test");
    expect(updates).toEqual([
      expect.objectContaining({ stripeCustomerIdSandbox: "cus_test" }),
    ]);
  });

  it("refuses sandbox checkout for a real captain", async () => {
    stripeMode.value = "sandbox";
    await expect(
      ensureStripeCustomerForHousehold({
        householdId: "hh_1",
        userId: "u_1",
        email: "ada@westara.io",
      }),
    ).rejects.toThrow("SANDBOX_CHECKOUT_NOT_ALLOWED");
    expect(customersCreate).not.toHaveBeenCalled();
  });
});

describe("buildStripeIdempotencyKey", () => {
  const now = new Date("2026-09-28T12:00:00Z");

  it("is stable for identical params in the same bucket", () => {
    const a = buildStripeIdempotencyKey("s", ["hh"], { x: 1 }, now);
    const b = buildStripeIdempotencyKey(
      "s",
      ["hh"],
      { x: 1 },
      new Date(now.getTime() + 1000),
    );
    expect(a).toBe(b);
  });

  it("changes with params or bucket", () => {
    const a = buildStripeIdempotencyKey("s", ["hh"], { x: 1 }, now);
    expect(buildStripeIdempotencyKey("s", ["hh"], { x: 2 }, now)).not.toBe(a);
    expect(
      buildStripeIdempotencyKey(
        "s",
        ["hh"],
        { x: 1 },
        new Date(now.getTime() + STRIPE_IDEMPOTENCY_BUCKET_MS),
      ),
    ).not.toBe(a);
  });
});
