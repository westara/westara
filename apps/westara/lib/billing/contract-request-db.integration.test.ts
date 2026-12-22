/**
 * Real-Postgres checks for the PR #21 S1/S2 guards (migration 0139 schema):
 * conditional writes lose against an objection, deferred-apply claims are
 * atomic, and the due query only returns live deferred rows.
 */
import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { contractRequestDbStore as store } from "@/lib/billing/contract-request-adapters";
import { withServiceDb } from "@/lib/db";
import { contractRequests } from "@/lib/db/contract-requests-schema";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const ACTOR = "00000000-0000-4000-8000-0000000000a1";

describe.skipIf(!hasDb)("contract_requests guards (real PG)", () => {
  const ids: string[] = [];
  const now = new Date();

  async function row(over: Partial<typeof contractRequests.$inferInsert> = {}) {
    const [r] = await withServiceDb((db) =>
      db
        .insert(contractRequests)
        .values({
          type: "withdraw",
          name: "Race Test",
          email: `race-${crypto.randomUUID()}@example.test`,
          confirmationEmail: "race@example.test",
          idempotencyKey: `race-${crypto.randomUUID()}`,
          status: "pending_review",
          ...over,
        })
        .returning({ id: contractRequests.id }),
    );
    if (!r) throw new Error("insert failed");
    ids.push(r.id);
    return r.id;
  }

  afterAll(async () => {
    if (ids.length) {
      await withServiceDb((db) =>
        db.delete(contractRequests).where(inArray(contractRequests.id, ids)),
      );
    }
  });

  it("S2: after an objection the Execute final write loses (WHERE objected_at IS NULL)", async () => {
    const id = await row();
    expect(await store.claimExecution(id, ACTOR, now)).not.toBeNull();
    expect(await store.recordObjection(id, now)).toBe(true);
    await store.update(id, { status: "objected", objectionOutcome: "blocked" });
    const won = await store.updateIfNotObjected(id, {
      status: "processed",
      executedAt: now,
    });
    expect(won).toBe(false);
    const r = await store.findById(id);
    expect(r?.status).toBe("objected");
    expect(r?.executedAt).toBeNull();
  });

  it("S2: concurrent objection vs final write → exactly one outcome sticks", async () => {
    for (let i = 0; i < 10; i += 1) {
      const id = await row();
      await store.claimExecution(id, ACTOR, now);
      const [objected, wrote] = await Promise.all([
        store.recordObjection(id, now),
        store.updateIfNotObjected(id, {
          executedAt: now,
          status: "needs_review",
        }),
      ]);
      expect(objected).toBe(true);
      const r = await store.findById(id);
      // Either the write landed before the objection (and Execute must hand
      // it to ops), or it lost — never "written after objected".
      if (wrote) expect(r?.executedAt).not.toBeNull();
      else expect(r?.executedAt).toBeNull();
      expect(r?.objectedAt).not.toBeNull();
    }
  });

  it("S1: deferred-apply claim is atomic and blocked by an objection", async () => {
    const due = new Date(now.getTime() - 60_000);
    const id = await row({
      type: "cancel",
      status: "processed",
      stripeAction: "deferred_set_cancel_at_period_end",
      stripeApplyAt: due,
      contractEndAt: new Date(now.getTime() + 3_600_000),
    });
    const listed = await store.listDeferredDue(now, 500);
    expect(listed.map((r) => r.id)).toContain(id);
    const claims = await Promise.all(
      Array.from({ length: 8 }, () => store.claimDeferredApply(id, now)),
    );
    expect(claims.filter(Boolean)).toHaveLength(1);
    await store.update(id, { executionClaimedAt: null });
    expect(await store.recordObjection(id, now)).toBe(true);
    expect(await store.claimDeferredApply(id, now)).toBeNull();
    expect(
      (await store.listDeferredDue(now, 500)).map((r) => r.id),
    ).not.toContain(id);
  });

  it("S1: due query skips future, reverted and non-deferred rows; stale claims can be taken over", async () => {
    const future = await row({
      type: "cancel",
      status: "processed",
      stripeAction: "deferred_set_cancel_at_period_end",
      stripeApplyAt: new Date(now.getTime() + 3_600_000),
    });
    const reverted = await row({
      type: "cancel",
      status: "objected",
      stripeAction: "deferred_set_cancel_at_period_end_reverted",
      stripeApplyAt: null,
    });
    const stale = await row({
      type: "cancel",
      status: "processed",
      stripeAction: "deferred_set_cancel_at_date",
      stripeApplyAt: new Date(now.getTime() - 60_000),
      executionClaimedAt: new Date(now.getTime() - 60 * 60_000),
    });
    const listed = (await store.listDeferredDue(now, 500)).map((r) => r.id);
    expect(listed).not.toContain(future);
    expect(listed).not.toContain(reverted);
    expect(listed).toContain(stale);
    expect(await store.claimDeferredApply(reverted, now)).toBeNull();
    expect(await store.claimDeferredApply(stale, now)).not.toBeNull();
  });

  it("late-charge candidates: only non-objected cancels of this subscription that went through the deferral flow", async () => {
    const sub = `sub_${crypto.randomUUID()}`;
    const end = new Date(now.getTime() - 3_600_000);
    const applied = await row({
      type: "cancel",
      status: "processed",
      matchedSubscriptionId: sub,
      stripeAction: "set_cancel_at_period_end",
      stripeApplyAt: new Date(end.getTime() - 6 * 3_600_000),
      contractEndAt: end,
    });
    const direct = await row({
      type: "cancel",
      status: "processed",
      matchedSubscriptionId: sub,
      stripeAction: "set_cancel_at_period_end",
      contractEndAt: end,
    });
    const objected = await row({
      type: "cancel",
      status: "objected",
      matchedSubscriptionId: sub,
      stripeAction: "deferred_set_cancel_at_period_end",
      stripeApplyAt: end,
      contractEndAt: end,
      objectedAt: now,
    });
    const other = await row({
      type: "cancel",
      status: "processed",
      matchedSubscriptionId: `${sub}_other`,
      stripeAction: "set_cancel_at_period_end",
      stripeApplyAt: end,
      contractEndAt: end,
    });
    const found = (await store.findLateRefundCandidates(sub)).map((r) => r.id);
    expect(found).toContain(applied);
    expect(found).not.toContain(direct);
    expect(found).not.toContain(objected);
    expect(found).not.toContain(other);
    // refund_calc round-trips for the per-invoice dedupe.
    await store.update(applied, {
      refundCalc: {
        method: "late_charge_refund",
        currency: "eur",
        refundCents: 999,
        contractEndAt: end.toISOString(),
        invoices: [
          {
            invoiceId: "in_1",
            refundCents: 999,
            currency: "eur",
            periodStart: end.toISOString(),
            creditNoteId: "cn_1",
            refundedAt: now.toISOString(),
          },
        ],
        note: "test",
      },
    });
    const r = await store.findById(applied);
    expect(r?.refundCalc).toMatchObject({
      method: "late_charge_refund",
      invoices: [{ invoiceId: "in_1" }],
    });
  });
});
