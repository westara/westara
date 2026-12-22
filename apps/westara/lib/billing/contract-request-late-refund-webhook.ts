import "server-only";

/**
 * `invoice.paid` side of the late-charge rule (Legal NOTES §9.1a no. 2):
 * a paid invoice for a period starting at or after the confirmed end of a
 * cancellation that went through the deferral flow is refunded in full —
 * the same refund as the deferred-apply job (same idempotency key per
 * invoice, same audit / ops alert / customer notice). If the plan is still
 * running in Stripe, it is ended first (no proration, no new invoice).
 */

import type Stripe from "stripe";

import { applyDeferredContractSchedule } from "@/lib/billing/contract-request-deferred";
import {
  isChargeAfterContractEnd,
  LATE_APPLY_STRIPE_ACTION,
  refundChargesAfterContractEnd,
} from "@/lib/billing/contract-request-late-refund";
import {
  appendNote,
  type ContractPaidInvoice,
  type ContractRequestDeps,
  errorMessage,
  idemKey,
} from "@/lib/billing/contract-request-service";
import { parseDeferredStripeAction } from "@/lib/billing/contract-request-shared";
import { stripeInvoiceChargeFacts } from "@/lib/billing/contract-request-stripe";
import { stripeObjectId } from "@/lib/billing/webhook-routing-shared";

const ENDED = new Set(["canceled", "incomplete_expired"]);

export type LateChargeWebhookResult = {
  matched: number;
  refunded: number;
  failed: number;
};

export async function refundPaidInvoiceAfterContractEnd(input: {
  subscriptionId: string;
  invoice: ContractPaidInvoice;
  deps: ContractRequestDeps;
}): Promise<LateChargeWebhookResult> {
  const { deps, invoice } = input;
  const result: LateChargeWebhookResult = {
    matched: 0,
    refunded: 0,
    failed: 0,
  };
  if (!deps.stripe) return result;
  const rows = await deps.store.findLateRefundCandidates(input.subscriptionId);
  for (const row of rows) {
    if (
      !row.contractEndAt ||
      !isChargeAfterContractEnd(invoice, row.contractEndAt)
    ) {
      continue;
    }
    result.matched += 1;
    try {
      if (parseDeferredStripeAction(row.stripeAction)) {
        // The job has not applied it yet: its late path ends the plan and
        // refunds (skipped = the job holds the claim right now).
        await applyDeferredContractSchedule(row.id, deps);
      } else {
        const sub = await deps.stripe.retrieve(input.subscriptionId);
        if (sub && !ENDED.has(sub.status)) {
          await deps.stripe.cancelNow(
            input.subscriptionId,
            idemKey(row.id, "late_cancel_now"),
          );
          const fresh = await deps.store.findById(row.id);
          await deps.store.update(row.id, {
            stripeAction: LATE_APPLY_STRIPE_ACTION,
            notes: appendNote(
              fresh?.notes ?? row.notes,
              `renewal charged after the confirmed end (${invoice.id}) — plan ended now; refunded in full automatically`,
            ),
          });
        }
      }
      const res = await refundChargesAfterContractEnd({
        requestId: row.id,
        source: "webhook",
        extra: [invoice],
        deps,
      });
      result.refunded += res.refunded.length;
      result.failed += res.failed.length;
    } catch (error) {
      result.failed += 1;
      deps.logger?.error("contract_request.late_refund_webhook_failed", {
        id: row.id,
        invoiceId: invoice.id,
        message: errorMessage(error),
      });
      deps.alert?.("contract_request.late_charge_refund_failed", {
        id: row.id,
        invoiceId: invoice.id,
        source: "webhook",
        message: errorMessage(error),
      });
    }
  }
  return result;
}

/** Webhook glue: throws on failure so Stripe retries (refunds replay safely). */
export async function handleInvoicePaidForContractRequests(
  invoice: Stripe.Invoice,
  deps?: ContractRequestDeps,
): Promise<LateChargeWebhookResult | null> {
  const subscriptionId = stripeObjectId(
    invoice.parent?.subscription_details?.subscription ?? null,
  );
  if (!subscriptionId || !invoice.id || (invoice.amount_paid ?? 0) <= 0) {
    return null;
  }
  const resolved =
    deps ??
    (await (
      await import("@/lib/billing/contract-request-adapters")
    ).productionContractRequestDeps());
  const result = await refundPaidInvoiceAfterContractEnd({
    subscriptionId,
    invoice: stripeInvoiceChargeFacts(invoice),
    deps: resolved,
  });
  if (result.failed > 0) {
    throw new Error("CONTRACT_LATE_CHARGE_REFUND_FAILED");
  }
  return result;
}
