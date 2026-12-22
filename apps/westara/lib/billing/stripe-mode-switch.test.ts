import { beforeEach, describe, expect, it, vi } from "vitest";

const insertOperatorAudit = vi.hoisted(() => vi.fn());

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ops/operator-audit", () => ({
  insertOperatorAudit,
}));

import { writeStripeModeSwitch } from "@/lib/ops/platform-runtime-settings";

describe("writeStripeModeSwitch", () => {
  beforeEach(() => {
    insertOperatorAudit.mockClear();
  });

  it("patches billing.stripeMode on the locked row and audits that transaction", async () => {
    const updates: Record<string, unknown>[] = [];
    const tx = {
      select: () => ({
        from: () => ({
          where: () => ({
            for: async () => [
              { billing: { stripeMode: "live", saasTrialDays: 14 } },
            ],
          }),
        }),
      }),
      update: () => ({
        set: (values: Record<string, unknown>) => ({
          where: async () => {
            updates.push(values);
          },
        }),
      }),
      insert: () => ({
        values: async () => {
          throw new Error("existing row must not insert");
        },
      }),
    };
    const db = {
      transaction: async (fn: (trx: typeof tx) => Promise<void>) => fn(tx),
    };

    const result = await writeStripeModeSwitch(db as never, {
      actorUserId: "actor-1",
      to: "sandbox",
    });

    expect(result).toEqual({ from: "live", to: "sandbox" });
    expect(updates).toHaveLength(1);
    expect(updates[0]).not.toHaveProperty("flags");
    expect(updates[0]).not.toHaveProperty("connectors");
    expect(updates[0]).not.toHaveProperty("btcWatch");
    expect(updates[0]?.billing).toMatchObject({
      stripeMode: "sandbox",
      saasTrialDays: 14,
    });
    expect(insertOperatorAudit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        actorUserId: "actor-1",
        action: "ops.stripe_mode_switch",
        entityType: "platform",
        metadata: { from: "live", to: "sandbox" },
      }),
    );
  });

  it("does not audit when the locked mode is already the target", async () => {
    const updates: unknown[] = [];
    const tx = {
      select: () => ({
        from: () => ({
          where: () => ({
            for: async () => [{ billing: { stripeMode: "sandbox" } }],
          }),
        }),
      }),
      update: () => ({
        set: () => ({
          where: async () => {
            updates.push(true);
          },
        }),
      }),
      insert: () => ({ values: async () => undefined }),
    };
    const db = {
      transaction: async (fn: (trx: typeof tx) => Promise<void>) => fn(tx),
    };

    const result = await writeStripeModeSwitch(db as never, {
      actorUserId: "actor-1",
      to: "sandbox",
    });

    expect(result).toEqual({ from: "sandbox", to: "sandbox" });
    expect(updates).toHaveLength(0);
    expect(insertOperatorAudit).not.toHaveBeenCalled();
  });

  it("still inserts the row when the previous mode was absent", async () => {
    const inserted: Record<string, unknown>[] = [];
    const tx = {
      select: () => ({
        from: () => ({
          where: () => ({
            for: async () => [],
          }),
        }),
      }),
      update: () => ({
        set: () => ({
          where: async () => {
            throw new Error("missing row must not update");
          },
        }),
      }),
      insert: () => ({
        values: async (row: Record<string, unknown>) => {
          inserted.push(row);
        },
      }),
    };
    const db = {
      transaction: async (fn: (trx: typeof tx) => Promise<void>) => fn(tx),
    };

    const result = await writeStripeModeSwitch(db as never, {
      actorUserId: "actor-1",
      to: "live",
    });

    expect(result).toEqual({ from: null, to: "live" });
    expect(inserted).toHaveLength(1);
    expect(inserted[0]?.billing).toMatchObject({ stripeMode: "live" });
    expect(insertOperatorAudit).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        metadata: { from: null, to: "live" },
      }),
    );
  });
});
