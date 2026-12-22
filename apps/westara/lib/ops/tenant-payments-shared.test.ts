import { describe, expect, it } from "vitest";

import {
  formatOpsMoneyCents,
  mapBtcpayInvoiceToOpsEvent,
  mapStripeInvoiceToOpsEvent,
  mapWithdrawalConsentToOpsEvent,
  mergeOpsPaymentEvents,
} from "@/lib/ops/tenant-payments-shared";

describe("formatOpsMoneyCents", () => {
  it("formats EUR cents", () => {
    expect(formatOpsMoneyCents(1299, "eur")).toBe("€12.99");
  });

  it("returns null when amount is missing or not finite", () => {
    expect(formatOpsMoneyCents(null, "EUR")).toBeNull();
    expect(formatOpsMoneyCents(Number.NaN, "EUR")).toBeNull();
  });
});

describe("payment event mappers", () => {
  it("prefers amount paid on Stripe invoices", () => {
    const event = mapStripeInvoiceToOpsEvent({
      id: "in_1",
      createdUnix: 1_700_000_000,
      status: "paid",
      amountPaidCents: 1799,
      amountDueCents: 0,
      currency: "eur",
      billingReason: "subscription_update",
      href: "https://dashboard.stripe.com/invoices/in_1",
    });
    expect(event.kind).toBe("stripe_invoice");
    expect(event.detail).toBe("subscription update");
    expect(event.amountLabel).toMatch(/17\.99/);
    expect(event.href).toContain("in_1");
  });

  it("labels BTCPay kind and plan", () => {
    const event = mapBtcpayInvoiceToOpsEvent({
      id: "row-1",
      btcpayInvoiceId: "inv_btc",
      createdAt: "2026-08-01T00:00:00.000Z",
      status: "settled",
      kind: "plan_change",
      planId: "saas_pro",
      amountCents: 1299,
      currency: "EUR",
      href: "https://pay.example/invoices/inv_btc",
    });
    expect(event.title).toBe("Bitcoin plan change");
    expect(event.detail).toBe("saas_pro");
    expect(event.status).toBe("settled");
  });

  it("labels withdrawal consent without an amount", () => {
    const event = mapWithdrawalConsentToOpsEvent({
      id: 42,
      createdAt: "2026-08-02T00:00:00.000Z",
      planId: "saas_family",
      paymentMethod: "stripe",
      mode: "upgraded",
    });
    expect(event.kind).toBe("withdrawal_consent");
    expect(event.amountLabel).toBeNull();
    expect(event.detail).toContain("Card");
    expect(event.detail).toContain("in-app change");
  });
});

describe("mergeOpsPaymentEvents", () => {
  it("sorts newest first and caps the list", () => {
    const merged = mergeOpsPaymentEvents(
      [
        mapWithdrawalConsentToOpsEvent({
          id: 1,
          createdAt: "2026-08-01T00:00:00.000Z",
          planId: "saas_pro",
          paymentMethod: "stripe",
          mode: "checkout",
        }),
        mapBtcpayInvoiceToOpsEvent({
          id: "b",
          btcpayInvoiceId: "inv",
          createdAt: "2026-08-03T00:00:00.000Z",
          status: "settled",
          kind: "checkout",
          planId: "saas_family",
          amountCents: 1799,
          currency: "EUR",
          href: null,
        }),
      ],
      1,
    );
    expect(merged).toHaveLength(1);
    expect(merged[0]?.kind).toBe("btcpay_invoice");
  });
});
