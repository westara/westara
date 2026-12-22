/**
 * Stripe adapter for the contract-request pipeline. Ids come from DB rows —
 * nothing hard-coded. Kept apart from the DB/mail adapters so the Stripe
 * parameters are unit-testable.
 *
 * One refund path only (PR #21 review, S1): the ops-calculated refund. Every
 * schedule / cancel therefore disables Stripe's automatic proration credits
 * (`proration_behavior: "none"`, `prorate: false`, `invoice_now: false`).
 * The single automatic exception (Legal NOTES §9.1a, L-24): a charge for a
 * period after the confirmed contract end is refunded in full through
 * `refundInvoiceInFull` — one credit note per invoice, idempotency key per
 * invoice — and nothing else in the app issues refunds.
 */
import "server-only";

import type Stripe from "stripe";

import { STRIPE_SUBSCRIPTION_TAX_OFF } from "@/lib/billing/checkout-tax-shared";
import type { ContractStripePort } from "@/lib/billing/contract-request-service";

function fromUnix(value: number | null | undefined): Date | null {
  return typeof value === "number" && value > 0 ? new Date(value * 1000) : null;
}

/** Normalize a Stripe subscription (ids are data, never constants). */
export function stripeSubscriptionFacts(sub: Stripe.Subscription) {
  const item = sub.items.data[0];
  const interval = item?.price?.recurring?.interval;
  const startedAt = fromUnix(sub.start_date);
  const trialEnd = fromUnix(sub.trial_end);
  return {
    id: sub.id,
    status: sub.status,
    cancelAtPeriodEnd: sub.cancel_at_period_end,
    periodEnd: fromUnix(item?.current_period_end),
    currentPeriodStart: fromUnix(item?.current_period_start),
    startedAt,
    // Year one / anniversaries count from the first paid anchor, not the
    // trial start (PR #21 review, S2).
    billingAnchorAt:
      fromUnix(sub.billing_cycle_anchor) ?? trialEnd ?? startedAt,
    trialEnd,
    interval:
      interval === "month" || interval === "year"
        ? (interval as "month" | "year")
        : null,
    currentPeriodPriceCents:
      typeof item?.price?.unit_amount === "number"
        ? item.price.unit_amount * (item.quantity ?? 1)
        : null,
    currency: item?.price?.currency ?? sub.currency ?? null,
  };
}

function endAtFromSubscription(sub: Stripe.Subscription): Date | null {
  return (
    fromUnix(sub.cancel_at) ?? fromUnix(sub.items.data[0]?.current_period_end)
  );
}

type StripeSubscriptionsApi = Pick<
  Stripe["subscriptions"],
  "retrieve" | "update" | "cancel"
>;
type StripeInvoicesApi = Pick<Stripe["invoices"], "list">;
type StripeCreditNotesApi = Pick<Stripe["creditNotes"], "create">;

/**
 * Charge facts of a paid invoice. `periodStart` is the latest service-period
 * start of its lines (UTC seconds from Stripe, like current_period_end): a
 * renewal invoice starts exactly at the old current_period_end.
 */
export function stripeInvoiceChargeFacts(inv: Stripe.Invoice) {
  const starts = (inv.lines?.data ?? [])
    .map((line) => line.period?.start)
    .filter((n): n is number => typeof n === "number" && n > 0);
  return {
    id: inv.id ?? "",
    amountPaidCents: inv.amount_paid ?? 0,
    refundedCents: inv.post_payment_credit_notes_amount ?? 0,
    currency: inv.currency,
    periodStart: starts.length > 0 ? fromUnix(Math.max(...starts)) : null,
  };
}

export function createContractStripePort(stripe: {
  subscriptions: StripeSubscriptionsApi;
  invoices: StripeInvoicesApi;
  creditNotes: StripeCreditNotesApi;
}): ContractStripePort {
  return {
    async retrieve(subscriptionId) {
      const sub = await stripe.subscriptions.retrieve(subscriptionId);
      return stripeSubscriptionFacts(sub);
    },
    async setCancelAtPeriodEnd(subscriptionId, idempotencyKey) {
      const sub = await stripe.subscriptions.update(
        subscriptionId,
        {
          cancel_at_period_end: true,
          proration_behavior: "none",
          ...STRIPE_SUBSCRIPTION_TAX_OFF,
        },
        { idempotencyKey },
      );
      return { endAt: endAtFromSubscription(sub) };
    },
    async setCancelAt(subscriptionId, at, idempotencyKey) {
      const sub = await stripe.subscriptions.update(
        subscriptionId,
        {
          cancel_at: Math.floor(at.getTime() / 1000),
          // Default would be create_prorations → automatic credit on top of
          // the ops 1/12 refund (double refund).
          proration_behavior: "none",
          ...STRIPE_SUBSCRIPTION_TAX_OFF,
        },
        { idempotencyKey },
      );
      return { endAt: endAtFromSubscription(sub) };
    },
    async revertCancel(subscriptionId, mode, idempotencyKey) {
      await stripe.subscriptions.update(
        subscriptionId,
        mode === "period_end"
          ? {
              cancel_at_period_end: false,
              proration_behavior: "none",
              ...STRIPE_SUBSCRIPTION_TAX_OFF,
            }
          : {
              cancel_at: "",
              proration_behavior: "none",
              ...STRIPE_SUBSCRIPTION_TAX_OFF,
            },
        { idempotencyKey },
      );
    },
    async cancelNow(subscriptionId, idempotencyKey) {
      // Refunds are an ops decision, never automatic.
      await stripe.subscriptions.cancel(
        subscriptionId,
        { prorate: false, invoice_now: false },
        { idempotencyKey },
      );
    },
    async listPayments(subscriptionId) {
      const invoices = await stripe.invoices.list({
        subscription: subscriptionId,
        status: "paid",
        limit: 100,
      });
      return invoices.data.map((inv) => ({
        amountPaidCents: inv.amount_paid ?? 0,
        refundedCents: inv.post_payment_credit_notes_amount ?? 0,
        currency: inv.currency,
      }));
    },
    async listPaidInvoices(subscriptionId) {
      const invoices = await stripe.invoices.list({
        subscription: subscriptionId,
        status: "paid",
        limit: 100,
      });
      return invoices.data.map(stripeInvoiceChargeFacts);
    },
    async refundInvoiceInFull({
      invoiceId,
      amountCents,
      idempotencyKey,
      metadata,
    }) {
      // Refund to the original payment method. Our own notice replaces
      // Stripe's credit-note e-mail (receipt style, customer locale).
      const note = await stripe.creditNotes.create(
        {
          invoice: invoiceId,
          amount: amountCents,
          refund_amount: amountCents,
          email_type: "none",
          memo: "Charge after the confirmed contract end — refunded in full",
          metadata,
        },
        { idempotencyKey },
      );
      return { creditNoteId: note.id };
    },
  };
}
