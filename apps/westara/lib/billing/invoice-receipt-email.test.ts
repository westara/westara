import type Stripe from "stripe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const send = vi.fn(async () => ({ ok: true as const }));
vi.mock("@/lib/email/resend-client", () => ({ sendCaptainEmail: send }));
vi.mock("@/lib/email/email-legal-footer", () => ({
  resolveEmailLegalFooter: async () => ({ html: "<p>f</p>", text: "f" }),
}));

const invoice = {
  id: "in_1",
  number: "WST-1",
  created: 1_760_000_000,
  period_start: 1_760_000_000,
  period_end: 1_762_000_000,
  amount_paid: 1299,
  currency: "eur",
  hosted_invoice_url: "https://invoice.stripe.com/i/x",
  invoice_pdf: "https://pay.stripe.com/x/pdf",
  customer_email: "max@example.com",
  customer_name: "Max",
  customer: "cus_1",
  lines: { data: [] },
} as unknown as Stripe.Invoice;

describe("sendInvoiceReceiptEmail (test mode only)", () => {
  beforeEach(() => {
    send.mockClear();
    process.env.NEXTAUTH_URL = "https://app.westara.io";
  });
  afterEach(() => {
    delete process.env.EMAIL_OWN_INVOICE_TEST;
  });

  it("never sends for live-mode events, even with the flag", async () => {
    process.env.EMAIL_OWN_INVOICE_TEST = "1";
    const { sendInvoiceReceiptEmail } = await import("./invoice-receipt-email");
    expect(await sendInvoiceReceiptEmail(invoice, { livemode: true })).toEqual({
      sent: false,
      reason: "disabled",
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("does not send in test mode without the flag", async () => {
    const { sendInvoiceReceiptEmail } = await import("./invoice-receipt-email");
    await sendInvoiceReceiptEmail(invoice, { livemode: false });
    expect(send).not.toHaveBeenCalled();
  });

  it("sends in test mode with the flag", async () => {
    process.env.EMAIL_OWN_INVOICE_TEST = "1";
    const { sendInvoiceReceiptEmail } = await import("./invoice-receipt-email");
    expect(await sendInvoiceReceiptEmail(invoice, { livemode: false })).toEqual(
      {
        sent: true,
      },
    );
    expect(send).toHaveBeenCalledTimes(1);
  });
});
