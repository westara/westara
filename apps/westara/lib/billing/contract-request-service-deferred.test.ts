import { describe, expect, it, vi } from "vitest";
import {
  applyDeferredContractSchedule,
  runDeferredContractApplyPass,
} from "@/lib/billing/contract-request-deferred";
import {
  executeContractRequest,
  recordContractObjection,
} from "@/lib/billing/contract-request-execution";
import {
  isChargeAfterContractEnd,
  LATE_APPLY_STRIPE_ACTION,
  lateRefundIdempotencyKey,
} from "@/lib/billing/contract-request-late-refund";
import { refundPaidInvoiceAfterContractEnd } from "@/lib/billing/contract-request-late-refund-webhook";
import type {
  ContractPaidInvoice,
  ContractRequestDeps,
} from "@/lib/billing/contract-request-service";
import {
  CONTRACT_DEFERRED_APPLY_LEAD_HOURS,
  deferredStripeApplyAt,
} from "@/lib/billing/contract-request-shared";

import {
  NOW,
  OWNER,
  stripeMock,
  submitAndProcess,
} from "./contract-request-service.fixtures";

const ACTOR = "99999999-9999-4999-8999-999999999999";

// ── S1: deferred schedule + revert after the subscription ended ──

/** Period ends 46 h after NOW — inside the 7-day objection window. */
const SOON_END = new Date("2026-09-29T08:00:00Z");
const HOUR = 60 * 60 * 1000;

function soonStripe(over: Parameters<typeof stripeMock>[0] = {}) {
  const stripe = stripeMock({ periodEnd: SOON_END, ...over });
  stripe.setCancelAtPeriodEnd = vi.fn(async (_id: string, key: string) => {
    stripe.calls.push(`period_end:${key}`);
    return { endAt: SOON_END };
  });
  return stripe;
}

function at(d: ContractRequestDeps, when: Date): ContractRequestDeps {
  return { ...d, now: () => when };
}

describe("deferredStripeApplyAt (pure)", () => {
  const base = {
    stripeAction: "set_cancel_at_period_end",
    submittedAt: NOW,
    now: NOW,
  };
  it("defers when the end is inside the window", () => {
    expect(
      deferredStripeApplyAt({ ...base, stripePeriodEnd: SOON_END })?.getTime(),
    ).toBe(SOON_END.getTime() - CONTRACT_DEFERRED_APPLY_LEAD_HOURS * HOUR);
  });
  it("applies now when the end is outside the window", () => {
    expect(
      deferredStripeApplyAt({
        ...base,
        stripePeriodEnd: new Date("2026-10-20T08:00:00Z"),
      }),
    ).toBeNull();
  });
  it("applies now when less than the lead is left (never risk a renewal)", () => {
    expect(
      deferredStripeApplyAt({
        ...base,
        stripePeriodEnd: new Date(NOW.getTime() + 2 * HOUR),
      }),
    ).toBeNull();
  });
  it("never defers irreversible or no-op actions", () => {
    for (const stripeAction of [
      "cancel_immediately",
      "none",
      "already_scheduled",
    ]) {
      expect(
        deferredStripeApplyAt({
          ...base,
          stripeAction,
          stripePeriodEnd: SOON_END,
        }),
      ).toBeNull();
    }
  });
  it("date-source rule: a locally computed cancel_at date is never deferred", () => {
    expect(
      deferredStripeApplyAt({
        ...base,
        stripeAction: "set_cancel_at_date",
        stripePeriodEnd: SOON_END,
      }),
    ).toBeNull();
  });
  it("date-source rule: apply time is exactly Stripe current_period_end − 6 h", () => {
    // current_period_end arrives as UTC seconds → Date(seconds * 1000).
    const periodEndSeconds = 1790668800; // 2026-09-29T08:00:00Z
    const end = new Date(periodEndSeconds * 1000);
    expect(end.toISOString()).toBe(SOON_END.toISOString());
    expect(
      deferredStripeApplyAt({ ...base, stripePeriodEnd: end })?.toISOString(),
    ).toBe("2026-09-29T02:00:00.000Z");
  });
});

describe("S1: ordinary cancel with the period ending inside the objection window", () => {
  it("records the cancellation as effective, sends the receipt, makes NO Stripe write", async () => {
    const stripe = soonStripe();
    const { merged, mail, row } = await submitAndProcess(OWNER, {}, stripe);
    expect(stripe.writes()).toBe(0);
    expect(merged.status).toBe("processed");
    expect(row()?.stripeAction).toBe("deferred_set_cancel_at_period_end");
    expect(row()?.stripeApplyAt?.toISOString()).toBe(
      "2026-09-29T02:00:00.000Z",
    );
    // § 312k Abs. 4: immediate receipt with the effective end date.
    expect(mail.receipts[0]?.outcome).toEqual({
      kind: "cancel_scheduled",
      endAt: SOON_END,
      refundCents: null,
      currency: null,
      // Legal NOTES §9.1a no. 5: receipt sentence in the deferred case.
      shortNotice: true,
    });
    expect(mail.receipts[0]?.objectionUrl).toMatch(/einwand/);
  });

  it("date-source rule: contract end = Stripe current_period_end, apply = end − 6 h exactly", async () => {
    const stripe = soonStripe();
    const { row } = await submitAndProcess(OWNER, {}, stripe);
    const sub = await stripe.retrieve("sub_from_db_row");
    expect(row()?.contractEndAt?.getTime()).toBe(sub?.periodEnd?.getTime());
    expect(
      (row()?.contractEndAt?.getTime() ?? 0) -
        (row()?.stripeApplyAt?.getTime() ?? 0),
    ).toBe(CONTRACT_DEFERRED_APPLY_LEAD_HOURS * HOUR);
  });

  it("date-source rule: a requested date (local cancel_at) inside the window is set in Stripe at once, never deferred", async () => {
    const stripe = soonStripe();
    const { row, mail } = await submitAndProcess(
      OWNER,
      { requestedDate: "2026-09-30" },
      stripe,
    );
    expect(stripe.setCancelAt).toHaveBeenCalledTimes(1);
    expect(row()?.stripeAction).toBe("set_cancel_at_date");
    expect(row()?.stripeApplyAt ?? null).toBeNull();
    const outcome = mail.receipts[0]?.outcome;
    expect(outcome && "shortNotice" in outcome).toBe(false);
  });

  it("job keeps the confirmed end even if Stripe's period end moved, and alerts ops", async () => {
    const stripe = soonStripe();
    const { d, processId, row } = await submitAndProcess(OWNER, {}, stripe);
    stripe.retrieve = vi.fn(async (id: string) => ({
      id,
      status: "active",
      cancelAtPeriodEnd: false,
      periodEnd: new Date(SOON_END.getTime() + 24 * HOUR),
      startedAt: new Date("2026-08-29T08:00:00Z"),
      billingAnchorAt: null,
      interval: "month" as const,
      trialEnd: null,
      currentPeriodStart: new Date("2026-08-29T08:00:00Z"),
      currentPeriodPriceCents: 999,
      currency: "eur",
    }));
    const alert = vi.fn();
    const due = { ...at(d, new Date("2026-09-29T03:00:00Z")), alert };
    expect(await applyDeferredContractSchedule(processId, due)).toBe("applied");
    expect(row()?.contractEndAt?.toISOString()).toBe(SOON_END.toISOString());
    expect(alert).toHaveBeenCalledWith(
      "contract_request.period_end_drift",
      expect.objectContaining({ confirmedEnd: SOON_END.toISOString() }),
    );
  });

  it("objection before the apply → reverted with zero Stripe calls; the job then does nothing", async () => {
    const stripe = soonStripe();
    const { d, processId, row } = await submitAndProcess(OWNER, {}, stripe);
    const before = stripe.total();
    const res = await recordContractObjection(processId, d);
    expect(res).toEqual({ ok: true, outcome: "reverted" });
    expect(stripe.total()).toBe(before);
    expect(row()?.status).toBe("objected");
    expect(row()?.stripeApplyAt).toBeNull();
    expect(row()?.contractEndAt).toBeNull();
    const pass = await runDeferredContractApplyPass(
      at(d, new Date(SOON_END.getTime() - HOUR)),
    );
    expect(pass.scanned).toBe(0);
    expect(stripe.writes()).toBe(0);
  });

  it("the job applies cancel_at_period_end before the end, once", async () => {
    const stripe = soonStripe();
    const { d, processId, row, mem } = await submitAndProcess(
      OWNER,
      {},
      stripe,
    );
    // Not due yet.
    expect(
      (
        await runDeferredContractApplyPass(
          at(d, new Date("2026-09-28T10:00:00Z")),
        )
      ).scanned,
    ).toBe(0);
    const due = at(d, new Date("2026-09-29T03:00:00Z"));
    const pass = await runDeferredContractApplyPass(due);
    expect(pass).toMatchObject({ scanned: 1, applied: 1, failed: 0 });
    expect(stripe.setCancelAtPeriodEnd).toHaveBeenCalledTimes(1);
    expect(stripe.setCancelAtPeriodEnd).toHaveBeenCalledWith(
      "sub_from_db_row",
      expect.stringMatching(new RegExp(`${processId}:cancel_at_period_end$`)),
    );
    expect(row()?.stripeAction).toBe("set_cancel_at_period_end");
    // Kept as the "cancelled through the deferral flow" marker (webhook).
    expect(row()?.stripeApplyAt?.toISOString()).toBe(
      "2026-09-29T02:00:00.000Z",
    );
    expect(row()?.contractEndAt?.toISOString()).toBe(SOON_END.toISOString());
    expect(row()?.executionClaimedAt).toBeNull();
    expect(row()?.status).toBe("processed");
    expect(mem.audits.map((a) => a.action)).toContain(
      "contract_request.deferred_applied",
    );
    await runDeferredContractApplyPass(due);
    expect(stripe.setCancelAtPeriodEnd).toHaveBeenCalledTimes(1);
    // After the apply, a normal objection reverts in Stripe.
    const res = await recordContractObjection(processId, due);
    expect(res).toEqual({ ok: true, outcome: "reverted" });
    expect(stripe.revertCancel).toHaveBeenCalledWith(
      "sub_from_db_row",
      "period_end",
      expect.stringMatching(/:revert$/),
    );
  });

  it("race: objection lands while the job is calling Stripe → schedule reverted at once", async () => {
    const stripe = soonStripe();
    const { d, processId, row } = await submitAndProcess(OWNER, {}, stripe);
    const due = at(d, new Date("2026-09-29T03:00:00Z"));
    let objection: Awaited<ReturnType<typeof recordContractObjection>> | null =
      null;
    stripe.setCancelAtPeriodEnd = vi.fn(async (_id: string, key: string) => {
      stripe.calls.push(`period_end:${key}`);
      objection = await recordContractObjection(processId, due);
      return { endAt: SOON_END };
    });
    const outcome = await applyDeferredContractSchedule(processId, due);
    expect(outcome).toBe("reverted_after_objection");
    expect(objection).toEqual({ ok: true, outcome: "reverted" });
    // Objection reverted (no-op in Stripe at that point) and the job reverted
    // again with its own key after its schedule landed.
    expect(stripe.calls).toEqual([
      expect.stringMatching(/:cancel_at_period_end$/),
      expect.stringMatching(/^revert:period_end:.+:revert$/),
      expect.stringMatching(
        /^revert:period_end:.+:revert_after_deferred_apply$/,
      ),
    ]);
    expect(row()?.status).toBe("objected");
    expect(row()?.objectionOutcome).toBe("reverted");
    expect(row()?.contractEndAt).toBeNull();
    expect(row()?.stripeApplyAt).toBeNull();
  });

  it("late apply (after the confirmed end) → ends the plan now and refunds the renewal IN FULL, alerts ops, notifies the customer", async () => {
    const stripe = soonStripe();
    const { d, processId, row, mem, mail } = await submitAndProcess(
      OWNER,
      {},
      stripe,
    );
    stripe.listPaidInvoices = vi.fn(async () => [
      // Old period — before the end: never refunded.
      {
        id: "in_old",
        amountPaidCents: 999,
        refundedCents: 0,
        currency: "eur",
        periodStart: new Date("2026-08-29T08:00:00Z"),
      },
      // Renewal starting exactly at the confirmed end.
      {
        id: "in_renewal",
        amountPaidCents: 999,
        refundedCents: 0,
        currency: "eur",
        periodStart: SOON_END,
      },
    ]);
    const alert = vi.fn();
    const late = {
      ...at(d, new Date(SOON_END.getTime() + 2 * HOUR)),
      alert,
    };
    expect(await applyDeferredContractSchedule(processId, late)).toBe("missed");
    // No cancel_at_period_end any more: the plan is ended now.
    expect(stripe.setCancelAtPeriodEnd).not.toHaveBeenCalled();
    expect(stripe.cancelNow).toHaveBeenCalledWith(
      "sub_from_db_row",
      `contract-request:${processId}:late_cancel_now`,
    );
    expect(stripe.refundInvoiceInFull).toHaveBeenCalledTimes(1);
    expect(stripe.refundInvoiceInFull).toHaveBeenCalledWith({
      invoiceId: "in_renewal",
      amountCents: 999,
      idempotencyKey: `contract-request:${processId}:late_refund:in_renewal`,
      metadata: expect.objectContaining({ contract_request_id: processId }),
    });
    const r = row() as unknown as Record<string, unknown>;
    expect(row()?.stripeAction).toBe(LATE_APPLY_STRIPE_ACTION);
    expect(row()?.status).toBe("processed");
    expect(r.refundReviewRequired).toBe(false);
    expect(r.refundAmountCents).toBe(999);
    expect(r.refundCalc).toMatchObject({
      method: "late_charge_refund",
      refundCents: 999,
      invoices: [{ invoiceId: "in_renewal", creditNoteId: "cn_in_renewal" }],
    });
    expect(row()?.notes).not.toMatch(/refund check|check for a renewal/);
    expect(mem.audits.map((a) => a.action)).toContain(
      "contract_request.late_refund",
    );
    expect(alert).toHaveBeenCalledWith(
      "contract_request.late_charge_refunded",
      expect.objectContaining({ refunded: ["in_renewal"] }),
    );
    expect(mail.support.at(-1)?.stripeAction).toBe("late_charge_refunded");
    expect(mail.notices).toEqual([
      expect.objectContaining({
        to: "anna@example.com",
        locale: "de",
        amountCents: 999,
        currency: "eur",
        contractEndAt: SOON_END,
      }),
    ]);
  });

  it("late refund is idempotent: a replay makes no second refund and no second notice", async () => {
    const stripe = soonStripe();
    const { d, processId, mail } = await submitAndProcess(OWNER, {}, stripe);
    const renewal = {
      id: "in_renewal",
      amountPaidCents: 999,
      refundedCents: 0,
      currency: "eur",
      periodStart: SOON_END,
    };
    stripe.listPaidInvoices = vi.fn(async () => [renewal]);
    const late = at(d, new Date(SOON_END.getTime() + 2 * HOUR));
    await applyDeferredContractSchedule(processId, late);
    // Webhook for the same invoice afterwards (Stripe still lists it).
    await refundPaidInvoiceAfterContractEnd({
      subscriptionId: "sub_from_db_row",
      invoice: renewal,
      deps: late,
    });
    expect(stripe.refundInvoiceInFull).toHaveBeenCalledTimes(1);
    expect(mail.notices).toHaveLength(1);
    // Already credited in Stripe (e.g. by hand) → nothing to refund.
    stripe.listPaidInvoices = vi.fn(async () => [
      { ...renewal, id: "in_2", refundedCents: 999 },
    ]);
    await refundPaidInvoiceAfterContractEnd({
      subscriptionId: "sub_from_db_row",
      invoice: { ...renewal, id: "in_2", refundedCents: 999 },
      deps: late,
    });
    expect(stripe.refundInvoiceInFull).toHaveBeenCalledTimes(1);
    expect(lateRefundIdempotencyKey(processId, "in_renewal")).toBe(
      `contract-request:${processId}:late_refund:in_renewal`,
    );
  });

  it("late refund failure → needs_review + alert (no silent loss)", async () => {
    const stripe = soonStripe();
    const { d, processId, row } = await submitAndProcess(OWNER, {}, stripe);
    stripe.listPaidInvoices = vi.fn(async () => [
      {
        id: "in_renewal",
        amountPaidCents: 999,
        refundedCents: 0,
        currency: "eur",
        periodStart: SOON_END,
      },
    ]);
    stripe.refundInvoiceInFull = vi.fn(async () => {
      throw new Error("card_declined");
    });
    const alert = vi.fn();
    const late = { ...at(d, new Date(SOON_END.getTime() + HOUR)), alert };
    expect(await applyDeferredContractSchedule(processId, late)).toBe("failed");
    expect(row()?.status).toBe("needs_review");
    expect(row()?.notes).toMatch(/late charge refund FAILED/);
    expect(alert).toHaveBeenCalledWith(
      "contract_request.late_charge_refund_failed",
      expect.anything(),
    );
  });

  it("Stripe failure keeps the row due for the next run and alerts ops", async () => {
    const stripe = soonStripe();
    const { d, processId, row } = await submitAndProcess(OWNER, {}, stripe);
    stripe.setCancelAtPeriodEnd = vi.fn(async () => {
      throw new Error("stripe down");
    });
    const due = at(d, new Date("2026-09-29T03:00:00Z"));
    expect(await applyDeferredContractSchedule(processId, due)).toBe("failed");
    expect(row()?.status).toBe("needs_review");
    expect(row()?.stripeAction).toBe("deferred_set_cancel_at_period_end");
    expect(row()?.executionClaimedAt).toBeNull();
    expect((await runDeferredContractApplyPass(due)).scanned).toBe(1);
  });

  it("less than the lead time left at submit → schedule set right away", async () => {
    const stripe = soonStripe({
      periodEnd: new Date(NOW.getTime() + 3 * HOUR),
    });
    stripe.setCancelAtPeriodEnd = vi.fn(async () => ({
      endAt: new Date(NOW.getTime() + 3 * HOUR),
    }));
    const { row } = await submitAndProcess(OWNER, {}, stripe);
    expect(stripe.setCancelAtPeriodEnd).toHaveBeenCalledTimes(1);
    expect(row()?.stripeAction).toBe("set_cancel_at_period_end");
    expect(row()?.stripeApplyAt ?? null).toBeNull();
  });
});

describe("S1: revert after the subscription already ended", () => {
  it("does not call Stripe's update, routes to ops with a clear state, tells the customer", async () => {
    const stripe = stripeMock();
    const { d, processId, row, mail } = await submitAndProcess(
      OWNER,
      {},
      stripe,
    );
    // Period ended, Stripe deleted the subscription (webhook → free plan).
    stripe.retrieve = vi.fn(async (id: string) => ({
      id,
      status: "canceled",
      cancelAtPeriodEnd: true,
      periodEnd: new Date("2026-10-20T08:00:00Z"),
      startedAt: new Date("2026-09-20T08:00:00Z"),
      billingAnchorAt: null,
      interval: "month" as const,
      trialEnd: null,
      currentPeriodStart: new Date("2026-09-20T08:00:00Z"),
      currentPeriodPriceCents: 999,
      currency: "eur",
    }));
    const res = await recordContractObjection(
      processId,
      at(d, new Date("2026-10-25T10:00:00Z")),
    );
    expect(res).toEqual({ ok: true, outcome: "ended" });
    expect(stripe.revertCancel).not.toHaveBeenCalled();
    // No new charge is created automatically.
    expect(stripe.cancelNow).not.toHaveBeenCalled();
    expect(row()?.status).toBe("needs_review");
    expect(row()?.objectionOutcome).toBe("needs_ops");
    expect(row()?.stripeAction).toBe(
      "set_cancel_at_period_end_ended_before_objection",
    );
    expect(row()?.notes).toMatch(/ONLY at the customer's explicit request/);
    expect(row()?.notes).toMatch(/same price and term/);
    expect(row()?.notes).toMatch(/text form/);
    expect(row()?.notes).toMatch(/no billing for the gap/);
    expect(mail.support.at(-1)?.row.status).toBe("needs_review");
  });

  it("revert rejected by Stripe for another reason → needs_ops, not a false 'reverted'", async () => {
    const stripe = stripeMock();
    const { d, processId, row } = await submitAndProcess(OWNER, {}, stripe);
    stripe.revertCancel = vi.fn(async () => {
      throw new Error("rate limited");
    });
    const res = await recordContractObjection(processId, d);
    expect(res).toEqual({ ok: true, outcome: "needs_ops" });
    expect(row()?.status).toBe("needs_review");
  });
});

// ── S2: objection vs. in-flight Execute ──

describe("S2: objection racing ops Execute", () => {
  it("objection after the claim but before Stripe → Execute aborts, zero Stripe writes", async () => {
    const stripe = stripeMock();
    const { d, processId, row } = await submitAndProcess(
      OWNER,
      { type: "withdraw" },
      stripe,
    );
    let objection: Awaited<ReturnType<typeof recordContractObjection>> | null =
      null;
    const realRetrieve = stripe.retrieve;
    stripe.retrieve = vi.fn(async (id: string) => {
      // Runs inside Execute, after claimExecution.
      objection ??= await recordContractObjection(processId, d);
      return realRetrieve(id);
    });
    const res = await executeContractRequest(processId, ACTOR, d);
    expect(res).toEqual({ ok: false, code: "OBJECTED" });
    expect(stripe.writes()).toBe(0);
    expect(objection).toEqual({ ok: true, outcome: "needs_ops" });
    expect(row()?.executedAt).toBeNull();
    expect(row()?.executionClaimedAt).toBeNull();
    expect(row()?.objectedAt).toEqual(NOW);
    // Execute did not overwrite the objection's status.
    expect(row()?.status).toBe("needs_review");
    expect(row()?.objectionOutcome).toBe("needs_ops");
  });

  it("objection while Stripe runs → customer never hears 'blocked', final write never says processed", async () => {
    const stripe = stripeMock();
    const { d, processId, row, mail } = await submitAndProcess(
      OWNER,
      { type: "withdraw" },
      stripe,
    );
    let objection: Awaited<ReturnType<typeof recordContractObjection>> | null =
      null;
    stripe.cancelNow = vi.fn(async (_id: string, key: string) => {
      stripe.calls.push(`cancel_now:${key}`);
      objection = await recordContractObjection(processId, d);
    });
    const res = await executeContractRequest(processId, ACTOR, d);
    expect(objection).toEqual({ ok: true, outcome: "needs_ops" });
    expect(res).toMatchObject({ ok: true, status: "needs_review" });
    expect(stripe.cancelNow).toHaveBeenCalledTimes(1);
    expect(row()?.status).toBe("needs_review");
    expect(row()?.objectionOutcome).toBe("needs_ops");
    expect(row()?.executedAt).toEqual(NOW);
    expect(row()?.notes).toMatch(/objection during Execute/);
    // No "your withdrawal was carried out" mail after the customer objected.
    expect(mail.receipts.some((m) => m.outcome.kind === "withdraw_ended")).toBe(
      false,
    );
  });

  it("objection first → Execute cannot claim (unchanged)", async () => {
    const stripe = stripeMock();
    const { d, processId } = await submitAndProcess(
      OWNER,
      { type: "withdraw" },
      stripe,
    );
    expect(await recordContractObjection(processId, d)).toEqual({
      ok: true,
      outcome: "blocked",
    });
    expect(await executeContractRequest(processId, ACTOR, d)).toEqual({
      ok: false,
      code: "OBJECTED",
    });
    expect(stripe.writes()).toBe(0);
  });
});

// ── Legal NOTES §9.1a: invoice.paid after the confirmed end (webhook) ──

describe("late charge via the invoice.paid webhook", () => {
  const renewal = (over: Partial<ContractPaidInvoice> = {}) => ({
    id: "in_wh",
    amountPaidCents: 999,
    refundedCents: 0,
    currency: "eur",
    periodStart: SOON_END,
    ...over,
  });

  it("row applied through the deferral flow, renewal paid anyway → plan ended, refunded in full", async () => {
    const stripe = soonStripe();
    const { d, processId, row, mail } = await submitAndProcess(
      OWNER,
      {},
      stripe,
    );
    await applyDeferredContractSchedule(
      processId,
      at(d, new Date("2026-09-29T03:00:00Z")),
    );
    const later = at(d, new Date(SOON_END.getTime() + HOUR));
    const res = await refundPaidInvoiceAfterContractEnd({
      subscriptionId: "sub_from_db_row",
      invoice: renewal(),
      deps: later,
    });
    expect(res).toEqual({ matched: 1, refunded: 1, failed: 0 });
    expect(stripe.cancelNow).toHaveBeenCalledWith(
      "sub_from_db_row",
      `contract-request:${processId}:late_cancel_now`,
    );
    expect(stripe.refundInvoiceInFull).toHaveBeenCalledWith(
      expect.objectContaining({
        invoiceId: "in_wh",
        amountCents: 999,
        idempotencyKey: `contract-request:${processId}:late_refund:in_wh`,
      }),
    );
    expect(row()?.stripeAction).toBe(LATE_APPLY_STRIPE_ACTION);
    expect(mail.notices).toHaveLength(1);
  });

  it("deferred row the job never reached → the webhook runs the late apply (cancel + refund)", async () => {
    const stripe = soonStripe();
    const { d, row } = await submitAndProcess(OWNER, {}, stripe);
    const later = at(d, new Date(SOON_END.getTime() + HOUR));
    const res = await refundPaidInvoiceAfterContractEnd({
      subscriptionId: "sub_from_db_row",
      invoice: renewal(),
      deps: later,
    });
    expect(res.refunded).toBe(1);
    expect(stripe.cancelNow).toHaveBeenCalledTimes(1);
    expect(stripe.refundInvoiceInFull).toHaveBeenCalledTimes(1);
    expect(row()?.stripeAction).toBe(LATE_APPLY_STRIPE_ACTION);
  });

  it("invoice for a period before the confirmed end → untouched", async () => {
    const stripe = soonStripe();
    const { d } = await submitAndProcess(OWNER, {}, stripe);
    const res = await refundPaidInvoiceAfterContractEnd({
      subscriptionId: "sub_from_db_row",
      invoice: renewal({ periodStart: new Date(SOON_END.getTime() - 1000) }),
      deps: d,
    });
    expect(res).toEqual({ matched: 0, refunded: 0, failed: 0 });
    expect(stripe.writes()).toBe(0);
  });

  it("cancellation not made through the deferral flow → no automatic refund", async () => {
    const stripe = stripeMock();
    const { d } = await submitAndProcess(OWNER, {}, stripe);
    const res = await refundPaidInvoiceAfterContractEnd({
      subscriptionId: "sub_from_db_row",
      invoice: renewal({ periodStart: new Date("2026-10-20T08:00:00Z") }),
      deps: d,
    });
    expect(res.matched).toBe(0);
    expect(stripe.refundInvoiceInFull).not.toHaveBeenCalled();
  });

  it("objected row → no refund, no cancel", async () => {
    const stripe = soonStripe();
    const { d, processId } = await submitAndProcess(OWNER, {}, stripe);
    await recordContractObjection(processId, d);
    const res = await refundPaidInvoiceAfterContractEnd({
      subscriptionId: "sub_from_db_row",
      invoice: renewal(),
      deps: at(d, new Date(SOON_END.getTime() + HOUR)),
    });
    expect(res.matched).toBe(0);
    expect(stripe.writes()).toBe(0);
  });

  it("boundary is whole UTC seconds: start == end counts, one second earlier does not", () => {
    expect(isChargeAfterContractEnd({ periodStart: SOON_END }, SOON_END)).toBe(
      true,
    );
    expect(
      isChargeAfterContractEnd(
        { periodStart: new Date(SOON_END.getTime() - 1000) },
        SOON_END,
      ),
    ).toBe(false);
    expect(isChargeAfterContractEnd({ periodStart: null }, SOON_END)).toBe(
      false,
    );
  });
});
