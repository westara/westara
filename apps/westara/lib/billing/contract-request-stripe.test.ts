import type Stripe from "stripe";
import { describe, expect, it, vi } from "vitest";

import { STRIPE_SUBSCRIPTION_TAX_OFF } from "@/lib/billing/checkout-tax-shared";
import {
  createContractStripePort,
  stripeInvoiceChargeFacts,
  stripeSubscriptionFacts,
} from "@/lib/billing/contract-request-stripe";

const unix = (iso: string) => Math.floor(new Date(iso).getTime() / 1000);

function sub(over: Partial<Stripe.Subscription> = {}): Stripe.Subscription {
  return {
    id: "sub_1",
    status: "active",
    cancel_at_period_end: false,
    cancel_at: null,
    start_date: unix("2025-09-10T00:00:00Z"),
    billing_cycle_anchor: unix("2025-09-30T00:00:00Z"),
    trial_end: unix("2025-09-30T00:00:00Z"),
    currency: "eur",
    items: {
      data: [
        {
          current_period_start: unix("2025-09-30T00:00:00Z"),
          current_period_end: unix("2026-09-30T00:00:00Z"),
          quantity: 1,
          price: {
            unit_amount: 12000,
            currency: "eur",
            recurring: { interval: "year" },
          },
        },
      ],
    },
    ...over,
  } as unknown as Stripe.Subscription;
}

function fakeStripe() {
  const update = vi.fn(async () => sub());
  const cancel = vi.fn(async () => sub({ status: "canceled" }));
  const retrieve = vi.fn(async () => sub());
  const list = vi.fn(async () => ({ data: [] as unknown[] }));
  const createCreditNote = vi.fn(async () => ({ id: "cn_1" }));
  const port = createContractStripePort({
    subscriptions: { update, cancel, retrieve } as never,
    invoices: { list } as never,
    creditNotes: { create: createCreditNote } as never,
  });
  return { port, update, cancel, list, createCreditNote };
}

/**
 * One refund path (PR #21 review S1): Stripe must never create its own
 * proration credit on top of the ops-calculated 1/12 refund.
 */
describe("contract Stripe port — no automatic proration", () => {
  it("cancel_at → proration_behavior none", async () => {
    const { port, update } = fakeStripe();
    await port.setCancelAt("sub_1", new Date("2026-11-01T00:00:00Z"), "k1");
    expect(update).toHaveBeenCalledWith(
      "sub_1",
      {
        cancel_at: unix("2026-11-01T00:00:00Z"),
        proration_behavior: "none",
        ...STRIPE_SUBSCRIPTION_TAX_OFF,
      },
      { idempotencyKey: "k1" },
    );
  });

  it("cancel_at_period_end → proration_behavior none", async () => {
    const { port, update } = fakeStripe();
    await port.setCancelAtPeriodEnd("sub_1", "k2");
    expect(update).toHaveBeenCalledWith(
      "sub_1",
      {
        cancel_at_period_end: true,
        proration_behavior: "none",
        ...STRIPE_SUBSCRIPTION_TAX_OFF,
      },
      { idempotencyKey: "k2" },
    );
  });

  it("immediate cancel → prorate false, invoice_now false", async () => {
    const { port, cancel } = fakeStripe();
    await port.cancelNow("sub_1", "k3");
    expect(cancel).toHaveBeenCalledWith(
      "sub_1",
      { prorate: false, invoice_now: false },
      { idempotencyKey: "k3" },
    );
  });

  it("objection revert → clears our schedule without proration", async () => {
    const { port, update } = fakeStripe();
    await port.revertCancel("sub_1", "period_end", "k4");
    await port.revertCancel("sub_1", "cancel_at", "k5");
    expect(update).toHaveBeenNthCalledWith(
      1,
      "sub_1",
      {
        cancel_at_period_end: false,
        proration_behavior: "none",
        ...STRIPE_SUBSCRIPTION_TAX_OFF,
      },
      { idempotencyKey: "k4" },
    );
    expect(update).toHaveBeenNthCalledWith(
      2,
      "sub_1",
      {
        cancel_at: "",
        proration_behavior: "none",
        ...STRIPE_SUBSCRIPTION_TAX_OFF,
      },
      { idempotencyKey: "k5" },
    );
  });
});

describe("stripeSubscriptionFacts — billing anchor (S2)", () => {
  it("uses billing_cycle_anchor, not the trial start", () => {
    const f = stripeSubscriptionFacts(sub());
    expect(f.startedAt?.toISOString()).toBe("2025-09-10T00:00:00.000Z");
    expect(f.billingAnchorAt?.toISOString()).toBe("2025-09-30T00:00:00.000Z");
  });

  it("falls back to trial_end, then start_date", () => {
    const noAnchor = stripeSubscriptionFacts(
      sub({ billing_cycle_anchor: 0 as never }),
    );
    expect(noAnchor.billingAnchorAt?.toISOString()).toBe(
      "2025-09-30T00:00:00.000Z",
    );
    const plain = stripeSubscriptionFacts(
      sub({ billing_cycle_anchor: 0 as never, trial_end: null }),
    );
    expect(plain.billingAnchorAt?.toISOString()).toBe(
      "2025-09-10T00:00:00.000Z",
    );
  });
});

describe("late-charge refund (Legal NOTES §9.1a)", () => {
  it("full refund via credit note, idempotency key per invoice, no Stripe mail", async () => {
    const { port, createCreditNote } = fakeStripe();
    const res = await port.refundInvoiceInFull({
      invoiceId: "in_9",
      amountCents: 999,
      idempotencyKey: "contract-request:r1:late_refund:in_9",
      metadata: { contract_request_id: "r1" },
    });
    expect(res).toEqual({ creditNoteId: "cn_1" });
    expect(createCreditNote).toHaveBeenCalledWith(
      expect.objectContaining({
        invoice: "in_9",
        amount: 999,
        refund_amount: 999,
        email_type: "none",
        metadata: { contract_request_id: "r1" },
      }),
      { idempotencyKey: "contract-request:r1:late_refund:in_9" },
    );
  });

  it("invoice period start = latest line period start (UTC seconds)", () => {
    const f = stripeInvoiceChargeFacts({
      id: "in_1",
      amount_paid: 999,
      post_payment_credit_notes_amount: 0,
      currency: "eur",
      lines: {
        data: [
          { period: { start: unix("2026-09-01T10:00:00Z"), end: 1 } },
          { period: { start: unix("2026-10-01T10:00:00Z"), end: 1 } },
        ],
      },
    } as unknown as Stripe.Invoice);
    expect(f.periodStart?.toISOString()).toBe("2026-10-01T10:00:00.000Z");
    expect(f.amountPaidCents).toBe(999);
  });

  it("lists paid invoices of the subscription", async () => {
    const { port, list } = fakeStripe();
    list.mockResolvedValueOnce({
      data: [
        {
          id: "in_2",
          amount_paid: 500,
          post_payment_credit_notes_amount: 100,
          currency: "eur",
          lines: { data: [] },
        },
      ],
    });
    const invoices = await port.listPaidInvoices("sub_1");
    expect(list).toHaveBeenCalledWith({
      subscription: "sub_1",
      status: "paid",
      limit: 100,
    });
    expect(invoices).toEqual([
      {
        id: "in_2",
        amountPaidCents: 500,
        refundedCents: 100,
        currency: "eur",
        periodStart: null,
      },
    ]);
  });
});
