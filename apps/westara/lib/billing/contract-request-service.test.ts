import { describe, expect, it, vi } from "vitest";
import {
  executeContractRequest,
  recordContractObjection,
} from "@/lib/billing/contract-request-execution";
import {
  contractRequestIdempotencyKey,
  hashContractRequestIp,
  processContractRequest,
  submitContractRequest,
} from "@/lib/billing/contract-request-service";

import {
  ctx,
  deps,
  input,
  mailMock,
  memoryStore,
  NO_MATCH,
  NOW,
  OWNER,
  stripeMock,
  submitAndProcess,
} from "./contract-request-service.fixtures";

describe("submitContractRequest", () => {
  it("anti-enumeration: identical receipt shape for known and unknown emails", async () => {
    const known = memoryStore(OWNER);
    const unknown = memoryStore(NO_MATCH);
    const a = await submitContractRequest(input(), ctx, {
      store: known.store,
      now: () => NOW,
    });
    const b = await submitContractRequest(input(), ctx, {
      store: unknown.store,
      now: () => NOW,
    });
    const strip = (r: typeof a.receipt) => ({ ...r, reference: "" });
    expect(strip(a.receipt)).toEqual(strip(b.receipt));
    // Submit never touches account matching.
    expect(known.store.matchEmail).not.toHaveBeenCalled();
    expect(unknown.store.matchEmail).not.toHaveBeenCalled();
  });

  it("repeat on the same Berlin day returns only a generic receipt — no stored data leaks", async () => {
    const { store, rows } = memoryStore();
    const victim = input({
      kind: "extraordinary",
      reason: "Umzug nach Neuseeland",
      contractRef: "K-4711",
      confirmationEmail: "anna.private@example.org",
      name: "Anna Schmidt",
    });
    const first = await submitContractRequest(victim, ctx, {
      store,
      now: () => NOW,
    });
    const later = new Date(NOW.getTime() + 60_000);
    // Attacker knows only the e-mail (+ type/kind).
    const again = await submitContractRequest(
      input({
        kind: "extraordinary",
        reason: "x",
        email: "ANNA@example.com",
        name: "Mallory",
      }),
      ctx,
      { store, now: () => later },
    );
    expect(rows.size).toBe(1);
    expect(first.processId).not.toBeNull();
    expect(again.processId).toBeNull();
    expect(again.receipt.generic).toBe(true);
    expect(again.receipt).toMatchObject({
      reference: "",
      name: "",
      email: "",
      confirmationEmail: "",
      contractRef: null,
      reason: null,
      requestedDate: null,
      orderDate: null,
      plan: "unknown",
    });
    // Not even the original timestamp or reference.
    expect(again.receipt.submittedAt).toBe(later.toISOString());
    const wire = JSON.stringify(again.receipt);
    for (const secret of [
      "Anna",
      "anna@example.com",
      "anna.private@example.org",
      "K-4711",
      "Neuseeland",
      first.receipt.reference,
      first.receipt.submittedAt,
    ]) {
      expect(wire).not.toContain(secret);
    }
  });

  it("audits every new declaration once (not repeats)", async () => {
    const { store, audits } = memoryStore();
    const first = await submitContractRequest(input(), ctx, {
      store,
      now: () => NOW,
    });
    await submitContractRequest(input(), ctx, { store, now: () => NOW });
    expect(audits).toEqual([
      expect.objectContaining({
        action: "contract_request.declared",
        requestId: first.processId,
      }),
    ]);
  });

  it("different declarations get different keys", () => {
    const a = contractRequestIdempotencyKey(input(), NOW);
    const b = contractRequestIdempotencyKey(input({ type: "withdraw" }), NOW);
    const c = contractRequestIdempotencyKey(
      input({ requestedDate: "2027-01-31" }),
      NOW,
    );
    expect(new Set([a, b, c]).size).toBe(3);
  });

  it("honeypot returns a decoy receipt and stores nothing", async () => {
    const { store, rows } = memoryStore();
    const res = await submitContractRequest(
      input(),
      { ...ctx, honeypotTripped: true },
      { store, now: () => NOW },
    );
    expect(rows.size).toBe(0);
    expect(res.processId).toBeNull();
    expect(res.receipt.reference).toMatch(/^[0-9A-F]{10}$/);
  });

  it("hashes IPs with a secret and drops unknown", () => {
    expect(hashContractRequestIp("unknown", "s")).toBeNull();
    const h = hashContractRequestIp("203.0.113.9", "s");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(h).not.toContain("203");
  });
});

describe("processContractRequest (after submit)", () => {
  const run = submitAndProcess;

  it("ordinary cancel → exactly one cancel_at_period_end, receipt with objection link", async () => {
    const { stripe, merged, mail } = await run(OWNER);
    expect(stripe?.setCancelAtPeriodEnd).toHaveBeenCalledTimes(1);
    expect(stripe?.setCancelAtPeriodEnd).toHaveBeenCalledWith(
      "sub_from_db_row",
      expect.stringMatching(/^contract-request:.+:cancel_at_period_end$/),
    );
    expect(stripe?.writes()).toBe(1);
    expect(merged.status).toBe("processed");
    expect(merged.contractEndAt?.toISOString()).toBe(
      "2026-10-20T08:00:00.000Z",
    );
    expect(mail.receipts).toHaveLength(1);
    expect(mail.receipts[0]?.to).toBe("anna@example.com");
    expect(mail.receipts[0]?.outcome).toEqual({
      kind: "cancel_scheduled",
      endAt: new Date("2026-10-20T08:00:00Z"),
      refundCents: null,
      currency: null,
    });
    expect(mail.receipts[0]?.objectionUrl).toMatch(/einwand\?token=/);
    expect(mail.support).toHaveLength(1);
  });

  it("anonymous extraordinary cancel → recorded, pending_review, ZERO Stripe calls", async () => {
    const stripe = stripeMock();
    const { merged, mail } = await run(
      OWNER,
      { kind: "extraordinary", reason: "Umzug" },
      stripe,
    );
    expect(stripe.total()).toBe(0);
    expect(merged.status).toBe("pending_review");
    expect(merged.stripeAction).toBeNull();
    expect(merged.contractEndAt).toBeNull();
    expect(mail.receipts[0]?.outcome).toEqual({
      kind: "cancel_extraordinary",
      fallbackEndAt: null,
    });
    expect(mail.receipts[0]?.objectionUrl).toBeTruthy();
    expect(mail.support).toHaveLength(1);
  });

  it("anonymous withdrawal → recorded, pending_review, ZERO Stripe calls", async () => {
    const stripe = stripeMock();
    const { merged, mail } = await run(OWNER, { type: "withdraw" }, stripe);
    expect(stripe.total()).toBe(0);
    expect(merged.status).toBe("pending_review");
    expect(merged.refundReviewRequired).toBe(false);
    expect(mail.receipts[0]?.outcome.kind).toBe("withdraw_pending");
    expect(mail.receipts[0]?.objectionUrl).toBeTruthy();
  });

  it("no match → needs_review, receipt still sent, no Stripe call, no objection link", async () => {
    const { stripe, merged, mail } = await run(NO_MATCH);
    expect(stripe?.total()).toBe(0);
    expect(merged.status).toBe("needs_review");
    expect(mail.receipts[0]?.outcome.kind).toBe("cancel_no_match");
    expect(mail.receipts[0]?.objectionUrl ?? null).toBeNull();
  });

  it("different confirmation address gets a neutral acknowledgement only", async () => {
    const { mail, merged } = await run(OWNER, {
      confirmationEmail: "someone-else@example.com",
    });
    const toConfirm = mail.receipts.find(
      (r) => r.to === "someone-else@example.com",
    );
    const toAccount = mail.receipts.find((r) => r.to === "anna@example.com");
    expect(toConfirm?.outcome).toEqual({ kind: "see_account_email" });
    expect(toConfirm?.objectionUrl ?? null).toBeNull();
    expect(toAccount?.outcome.kind).toBe("cancel_scheduled");
    expect(toAccount?.objectionUrl).toBeTruthy();
    expect(merged.receiptEmailSentAt).toEqual(NOW);
    expect(merged.accountEmailSentAt).toEqual(NOW);
  });

  it("member submission → needs_review, no Stripe change", async () => {
    const { stripe, merged } = await run({ ...OWNER, role: "member" });
    expect(stripe?.writes()).toBe(0);
    expect(merged.status).toBe("needs_review");
  });

  it("yearly after year one → cancel_at (not period end) + unused-months refund", async () => {
    const stripe = stripeMock({
      interval: "year",
      startedAt: new Date("2025-03-01T00:00:00Z"),
      periodEnd: new Date("2027-03-01T00:00:00Z"),
      currentPeriodPriceCents: 12000,
    });
    const { merged, mail } = await run(OWNER, {}, stripe);
    expect(stripe.setCancelAtPeriodEnd).not.toHaveBeenCalled();
    expect(stripe.setCancelAt).toHaveBeenCalledTimes(1);
    // Next anniversary ≥ 1 month after 27 Sep 2026 is 1 Nov; paid through
    // 1 Mar 2027 → 4 unused full months × 12000/12.
    expect(stripe.setCancelAt).toHaveBeenCalledWith(
      expect.any(String),
      new Date("2026-11-01T00:00:00.000Z"),
      expect.any(String),
    );
    expect(merged.refundReviewRequired).toBe(true);
    expect(merged.refundAmountCents).toBe(4000);
    expect(merged.status).toBe("needs_review");
    const outcome = mail.receipts[0]?.outcome;
    expect(outcome?.kind).toBe("cancel_scheduled");
    if (outcome?.kind === "cancel_scheduled")
      expect(outcome.refundCents).toBe(4000);
  });

  it("trial: year one counts from the billing anchor, not the trial start", async () => {
    // Trial started 10 Sep 2025, first paid period from 30 Sep 2025. On
    // 27 Sep 2026 year one is still running → plain period-end schedule.
    const stripe = stripeMock({
      interval: "year",
      startedAt: new Date("2025-09-10T00:00:00Z"),
      billingAnchorAt: new Date("2025-09-30T00:00:00Z"),
      trialEnd: new Date("2025-09-30T00:00:00Z"),
      periodEnd: new Date("2026-09-30T00:00:00Z"),
      currentPeriodPriceCents: 12000,
    });
    const { merged } = await run(OWNER, {}, stripe);
    expect(stripe.setCancelAt).not.toHaveBeenCalled();
    // Period end is 3 days away → inside the objection window: the
    // period-end schedule is deferred (S1), not a cancel_at date.
    expect(merged.stripeAction).toBe("deferred_set_cancel_at_period_end");
    expect(merged.contractEndAt?.toISOString()).toBe(
      "2026-09-30T00:00:00.000Z",
    );
    expect(merged.refundReviewRequired).toBe(false);
  });

  it("trial: anniversaries sit on the billing anchor day", async () => {
    const stripe = stripeMock({
      interval: "year",
      startedAt: new Date("2025-03-01T00:00:00Z"),
      billingAnchorAt: new Date("2025-03-15T00:00:00Z"),
      trialEnd: new Date("2025-03-15T00:00:00Z"),
      periodEnd: new Date("2027-03-15T00:00:00Z"),
      currentPeriodPriceCents: 12000,
    });
    await run(OWNER, {}, stripe);
    // ≥ 27 Oct → first anchor-day anniversary is 15 Nov (not 1 Nov).
    expect(stripe.setCancelAt).toHaveBeenCalledWith(
      expect.any(String),
      new Date("2026-11-15T00:00:00.000Z"),
      expect.any(String),
    );
  });

  it("Stripe failure → needs_review, pending receipt, support still notified", async () => {
    const stripe = stripeMock();
    stripe.setCancelAtPeriodEnd = vi.fn(async () => {
      throw new Error("stripe down");
    });
    const { merged, mail } = await run(OWNER, {}, stripe);
    expect(merged.status).toBe("needs_review");
    expect(merged.stripeAction).toBe("set_cancel_at_period_end_failed");
    expect(mail.receipts[0]?.outcome.kind).toBe("cancel_pending");
    expect(mail.support).toHaveLength(1);
  });

  it("processing twice is a no-op the second time", async () => {
    const { d, processId, mail } = await run(OWNER);
    await processContractRequest(processId, d);
    expect(mail.support).toHaveLength(1);
  });
});

const ACTOR = "99999999-9999-4999-8999-999999999999";

describe("executeContractRequest (ops, super_admin)", () => {
  it("withdrawal: Execute ends access once, calculates the refund, audits, mails", async () => {
    const stripe = stripeMock();
    const { d, processId, mem, mail, row } = await submitAndProcess(
      OWNER,
      { type: "withdraw" },
      stripe,
    );
    expect(stripe.total()).toBe(0);
    const res = await executeContractRequest(processId, ACTOR, d);
    expect(res).toMatchObject({ ok: true, alreadyExecuted: false });
    expect(stripe.cancelNow).toHaveBeenCalledTimes(1);
    expect(stripe.cancelNow).toHaveBeenCalledWith(
      "sub_from_db_row",
      expect.stringMatching(/:cancel_now$/),
    );
    expect(row()?.executedAt).toEqual(NOW);
    expect(row()?.refundAmountCents).toBe(999);
    expect(row()?.status).toBe("needs_review"); // refund still to pay
    expect(mem.audits.map((a) => a.action)).toContain(
      "contract_request.executed",
    );
    expect(
      mem.audits.find((a) => a.action === "contract_request.executed")
        ?.actorUserId,
    ).toBe(ACTOR);
    expect(mail.receipts.at(-1)?.outcome.kind).toBe("withdraw_ended");
  });

  it("is idempotent: a second Execute makes no Stripe call", async () => {
    const stripe = stripeMock();
    const { d, processId } = await submitAndProcess(
      OWNER,
      { type: "withdraw" },
      stripe,
    );
    await executeContractRequest(processId, ACTOR, d);
    const again = await executeContractRequest(processId, ACTOR, d);
    expect(again).toMatchObject({ ok: true, alreadyExecuted: true });
    expect(stripe.cancelNow).toHaveBeenCalledTimes(1);
    expect(stripe.listPayments).toHaveBeenCalledTimes(1);
  });

  it("concurrent claim → second caller gets IN_PROGRESS, no Stripe call", async () => {
    const stripe = stripeMock();
    const { d, processId, mem } = await submitAndProcess(
      OWNER,
      { type: "withdraw" },
      stripe,
    );
    await mem.store.claimExecution(processId, "other", NOW);
    const res = await executeContractRequest(processId, ACTOR, d);
    expect(res).toEqual({ ok: false, code: "IN_PROGRESS" });
    expect(stripe.writes()).toBe(0);
  });

  it("extraordinary cancel: Execute schedules the ordinary fallback end", async () => {
    const stripe = stripeMock();
    const { d, processId } = await submitAndProcess(
      OWNER,
      { kind: "extraordinary", reason: "Umzug" },
      stripe,
    );
    await executeContractRequest(processId, ACTOR, d);
    expect(stripe.setCancelAtPeriodEnd).toHaveBeenCalledTimes(1);
    expect(stripe.cancelNow).not.toHaveBeenCalled();
  });

  it("is blocked after an objection", async () => {
    const stripe = stripeMock();
    const { d, processId } = await submitAndProcess(
      OWNER,
      { type: "withdraw" },
      stripe,
    );
    await recordContractObjection(processId, d);
    const res = await executeContractRequest(processId, ACTOR, d);
    expect(res).toEqual({ ok: false, code: "OBJECTED" });
    expect(stripe.total()).toBe(0);
  });

  it("refuses rows outside the gate (ordinary cancel already processed)", async () => {
    const stripe = stripeMock();
    const { d, processId } = await submitAndProcess(OWNER, {}, stripe);
    const res = await executeContractRequest(processId, ACTOR, d);
    expect(res).toEqual({ ok: false, code: "NOT_EXECUTABLE" });
    expect(stripe.cancelNow).not.toHaveBeenCalled();
  });

  it("Stripe failure releases the claim so ops can retry", async () => {
    const stripe = stripeMock();
    const { d, processId, row } = await submitAndProcess(
      OWNER,
      { type: "withdraw" },
      stripe,
    );
    stripe.cancelNow = vi.fn(async () => {
      throw new Error("stripe down");
    });
    const res = await executeContractRequest(processId, ACTOR, d);
    expect(res).toEqual({ ok: false, code: "NOT_EXECUTABLE" });
    expect(row()?.status).toBe("pending_review");
    expect(row()?.executedAt).toBeNull();
    expect(row()?.executionClaimedAt).toBeNull();
  });

  it("a failed Stripe retrieve does not mark the request executed", async () => {
    // The retrieve fails, so the subscription is unknown and the decision
    // falls back to a review with no Stripe action. The request must go back
    // to the queue, not be marked executed.
    const stripe = stripeMock();
    const { d, processId, row } = await submitAndProcess(
      OWNER,
      { type: "withdraw" },
      stripe,
    );
    stripe.retrieve = vi.fn(async () => {
      throw new Error("stripe down");
    });
    const res = await executeContractRequest(processId, ACTOR, d);
    expect(res).toEqual({ ok: false, code: "NOT_EXECUTABLE" });
    expect(row()?.status).toBe("pending_review");
    expect(row()?.executedAt).toBeNull();
    expect(row()?.executionClaimedAt).toBeNull();
  });
});

describe("recordContractObjection (“Das war ich nicht”)", () => {
  it("ordinary cancel: reverts cancel_at_period_end once, logs, notifies ops", async () => {
    const stripe = stripeMock();
    const { d, processId, mem, mail, row } = await submitAndProcess(
      OWNER,
      {},
      stripe,
    );
    const res = await recordContractObjection(processId, d);
    expect(res).toEqual({ ok: true, outcome: "reverted" });
    expect(stripe.revertCancel).toHaveBeenCalledWith(
      "sub_from_db_row",
      "period_end",
      expect.stringMatching(/:revert$/),
    );
    expect(row()?.status).toBe("objected");
    expect(row()?.stripeAction).toBe("set_cancel_at_period_end_reverted");
    expect(mem.audits.map((a) => a.action)).toContain(
      "contract_request.objected",
    );
    expect(mail.support.at(-1)?.row.status).toBe("objected");

    // Single use: the second click only reports.
    // Neutral replay: reveals nothing about the state.
    const again = await recordContractObjection(processId, d);
    expect(again).toEqual({ ok: true, outcome: "recorded" });
    expect(stripe.revertCancel).toHaveBeenCalledTimes(1);
  });

  it("yearly cancel_at: reverts the date and drops the refund entry", async () => {
    const stripe = stripeMock({
      interval: "year",
      startedAt: new Date("2025-03-01T00:00:00Z"),
      periodEnd: new Date("2027-03-01T00:00:00Z"),
      currentPeriodPriceCents: 12000,
    });
    const { d, processId, row } = await submitAndProcess(OWNER, {}, stripe);
    await recordContractObjection(processId, d);
    expect(stripe.revertCancel).toHaveBeenCalledWith(
      "sub_from_db_row",
      "cancel_at",
      expect.any(String),
    );
    const r = row() as unknown as Record<string, unknown>;
    expect(r.refundReviewRequired).toBe(false);
  });

  it("pending withdrawal: blocks execution without touching Stripe", async () => {
    const stripe = stripeMock();
    const { d, processId, row } = await submitAndProcess(
      OWNER,
      { type: "withdraw" },
      stripe,
    );
    const res = await recordContractObjection(processId, d);
    expect(res).toEqual({ ok: true, outcome: "blocked" });
    expect(row()?.status).toBe("objected");
    expect(stripe.total()).toBe(0);
  });

  it("after execution: recorded and handed to ops", async () => {
    const stripe = stripeMock();
    const { d, processId, row } = await submitAndProcess(
      OWNER,
      { type: "withdraw" },
      stripe,
    );
    await executeContractRequest(processId, ACTOR, d);
    const res = await recordContractObjection(processId, d);
    expect(res).toEqual({ ok: true, outcome: "needs_ops" });
    expect(row()?.status).toBe("needs_review");
    expect(stripe.revertCancel).not.toHaveBeenCalled();
  });

  it("unknown id → NOT_FOUND", async () => {
    const { store } = memoryStore();
    const res = await recordContractObjection(
      "deadbeef-0000-4000-8000-000000000000",
      deps(store, stripeMock(), mailMock()),
    );
    expect(res).toEqual({ ok: false, code: "NOT_FOUND" });
  });
});
