import "server-only";

/**
 * No charge after the confirmed contract end (Legal NOTES §9.1a no. 2,
 * change-log L-24). Any paid invoice whose service period starts at or after
 * the confirmed end is refunded IN FULL automatically — no ops decision.
 *
 * - Contract end = the subscription's Stripe `current_period_end` (UTC
 *   seconds) captured at the declaration; compared in whole seconds against
 *   the invoice's line period start (same Stripe clock).
 * - One credit note per invoice, Stripe idempotency key per invoice
 *   (`contract-request:<id>:late_refund:<invoiceId>`); invoices already
 *   recorded on the row are skipped without a Stripe call.
 * - Every refund is audited (`contract_request.late_refund`), recorded in the
 *   row's refund fields, ops are alerted (support mail + Sentry) and the
 *   customer gets a notice in their locale.
 *
 * Callers: the deferred-apply job when it runs after the end, and the Stripe
 * `invoice.paid` webhook for rows cancelled through the deferral flow.
 */

import type { LateChargeRefundCalc } from "@/lib/billing/contract-refund-shared";
import {
  appendNote,
  type ContractPaidInvoice,
  type ContractRequestDeps,
  errorMessage,
  idemKey,
  type StoredContractRequest,
} from "@/lib/billing/contract-request-service";

/** Ops note when an objection arrives after the plan already ended. */
export const OBJECTION_AFTER_END_OPS_NOTE =
  "objection after the subscription ended — restart ONLY at the customer's explicit request: new subscription from the day of the request, same price and term, confirmed to the customer in text form (e-mail), no billing for the gap";

/** stripe_action after a deferred schedule had to end the plan late. */
export const LATE_APPLY_STRIPE_ACTION = "cancel_immediately_late_apply";

export function lateRefundIdempotencyKey(
  requestId: string,
  invoiceId: string,
): string {
  return idemKey(requestId, `late_refund:${invoiceId}`);
}

const toSeconds = (at: Date) => Math.floor(at.getTime() / 1000);

/** Charge for a period starting at or after the confirmed end (UTC s). */
export function isChargeAfterContractEnd(
  invoice: Pick<ContractPaidInvoice, "periodStart">,
  contractEndAt: Date,
): boolean {
  return (
    invoice.periodStart !== null &&
    toSeconds(invoice.periodStart) >= toSeconds(contractEndAt)
  );
}

export type LateRefundResult = {
  refunded: LateChargeRefundCalc["invoices"];
  failed: { invoiceId: string; message: string }[];
};

function recordedInvoiceIds(row: StoredContractRequest): Set<string> {
  const calc = row.refundCalc;
  if (calc?.method !== "late_charge_refund") return new Set();
  return new Set(calc.invoices.map((i) => i.invoiceId));
}

/**
 * Refund every qualifying invoice of the row's subscription. `extra` lets
 * the webhook pass the just-paid invoice (list endpoints can lag).
 * Throws only when Stripe cannot be listed; per-invoice failures are
 * returned (and alerted) so the caller can retry.
 */
export async function refundChargesAfterContractEnd(input: {
  requestId: string;
  source: "deferred_apply" | "webhook";
  extra?: ContractPaidInvoice[];
  deps: ContractRequestDeps;
}): Promise<LateRefundResult> {
  const { deps, requestId } = input;
  const now = deps.now?.() ?? new Date();
  const result: LateRefundResult = { refunded: [], failed: [] };
  const row = await deps.store.findById(requestId);
  const endAt = row?.contractEndAt ?? null;
  if (!row || !endAt || !row.matchedSubscriptionId || !deps.stripe) {
    return result;
  }
  const listed = await deps.stripe.listPaidInvoices(row.matchedSubscriptionId);
  const byId = new Map<string, ContractPaidInvoice>();
  for (const inv of [...listed, ...(input.extra ?? [])]) {
    if (inv.id && !byId.has(inv.id)) byId.set(inv.id, inv);
  }
  const done = recordedInvoiceIds(row);
  const due = [...byId.values()].filter(
    (inv) =>
      !done.has(inv.id) &&
      isChargeAfterContractEnd(inv, endAt) &&
      inv.amountPaidCents - inv.refundedCents > 0,
  );
  for (const inv of due) {
    const amount = inv.amountPaidCents - inv.refundedCents;
    try {
      const { creditNoteId } = await deps.stripe.refundInvoiceInFull({
        invoiceId: inv.id,
        amountCents: amount,
        idempotencyKey: lateRefundIdempotencyKey(requestId, inv.id),
        metadata: {
          contract_request_id: requestId,
          reason: "charge_after_contract_end",
          contract_end_at: endAt.toISOString(),
        },
      });
      result.refunded.push({
        invoiceId: inv.id,
        refundCents: amount,
        currency: inv.currency,
        periodStart: inv.periodStart?.toISOString() ?? null,
        creditNoteId,
        refundedAt: now.toISOString(),
      });
    } catch (error) {
      result.failed.push({ invoiceId: inv.id, message: errorMessage(error) });
    }
  }
  if (result.refunded.length === 0 && result.failed.length === 0) {
    return result;
  }
  await recordLateRefunds({ row, endAt, result, source: input.source, deps });
  return result;
}

async function recordLateRefunds(input: {
  row: StoredContractRequest;
  endAt: Date;
  result: LateRefundResult;
  source: "deferred_apply" | "webhook";
  deps: ContractRequestDeps;
}): Promise<void> {
  const { row, endAt, result, deps, source } = input;
  const log = deps.logger;
  const prior =
    row.refundCalc?.method === "late_charge_refund"
      ? row.refundCalc.invoices
      : [];
  const invoices = [...prior];
  for (const r of result.refunded) {
    if (!invoices.some((i) => i.invoiceId === r.invoiceId)) invoices.push(r);
  }
  const total = invoices.reduce((sum, i) => sum + i.refundCents, 0);
  const currency = invoices[0]?.currency ?? null;
  const calc: LateChargeRefundCalc = {
    method: "late_charge_refund",
    currency,
    refundCents: total,
    contractEndAt: endAt.toISOString(),
    invoices,
    note: "charges for periods after the confirmed contract end — refunded in full automatically (Legal NOTES §9.1a)",
  };
  let notes = row.notes;
  for (const r of result.refunded) {
    notes = appendNote(
      notes,
      `late charge refunded in full (${source}): ${r.invoiceId} ${(r.refundCents / 100).toFixed(2)} ${r.currency.toUpperCase()} (${r.creditNoteId})`,
    );
  }
  for (const f of result.failed) {
    notes = appendNote(
      notes,
      `late charge refund FAILED (${source}): ${f.invoiceId} — ${f.message}; retried automatically, refund by hand if it persists`,
    );
  }
  // A refunded row is settled; a failed one stays visible in the queue.
  const status = result.failed.length > 0 ? "needs_review" : row.status;
  if (result.refunded.length > 0 || prior.length > 0) {
    await deps.store.update(row.id, {
      refundCalc: calc,
      refundAmountCents: total,
      refundCurrency: currency,
      refundReviewRequired: false,
      status,
      notes,
    });
  } else {
    await deps.store.update(row.id, { status, notes });
  }
  for (const r of result.refunded) {
    try {
      await deps.store.audit({
        action: "contract_request.late_refund",
        requestId: row.id,
        metadata: {
          source,
          invoiceId: r.invoiceId,
          refundCents: r.refundCents,
          currency: r.currency,
          creditNoteId: r.creditNoteId,
          periodStart: r.periodStart,
          contractEndAt: endAt.toISOString(),
          idempotencyKey: lateRefundIdempotencyKey(row.id, r.invoiceId),
        },
      });
    } catch (error) {
      log?.warn("contract_request.audit_failed", {
        id: row.id,
        message: errorMessage(error),
      });
    }
  }

  // Ops alert: the existing support notification + Sentry.
  const alertMeta = {
    id: row.id,
    source,
    refunded: result.refunded.map((r) => r.invoiceId),
    failed: result.failed.map((f) => f.invoiceId),
    contractEndAt: endAt.toISOString(),
  };
  log?.error("contract_request.late_charge_refund", alertMeta);
  try {
    deps.alert?.(
      result.failed.length > 0
        ? "contract_request.late_charge_refund_failed"
        : "contract_request.late_charge_refunded",
      alertMeta,
    );
  } catch {
    // alerting must never break the refund bookkeeping
  }
  try {
    await deps.mail.sendSupport({
      row: { ...row, status, notes },
      decision: null,
      match: null,
      windowStatus: null,
      contractEndAt: endAt,
      stripeAction:
        result.failed.length > 0
          ? "late_charge_refund_failed"
          : "late_charge_refunded",
      refundCalc: calc,
    });
  } catch (error) {
    log?.error("contract_request.support_send_failed", {
      id: row.id,
      message: errorMessage(error),
    });
  }

  // Customer notice: only for refunds issued in this run.
  if (result.refunded.length > 0) {
    const amount = result.refunded.reduce((s, r) => s + r.refundCents, 0);
    try {
      await deps.mail.sendLateRefundNotice({
        to: row.email,
        name: row.name,
        locale: row.locale,
        requestId: row.id,
        contractEndAt: endAt,
        amountCents: amount,
        currency: result.refunded[0]?.currency ?? currency ?? "eur",
      });
    } catch (error) {
      log?.error("contract_request.late_refund_notice_failed", {
        id: row.id,
        message: errorMessage(error),
      });
    }
  }
}
