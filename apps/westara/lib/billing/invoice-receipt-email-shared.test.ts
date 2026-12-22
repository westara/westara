import type Stripe from "stripe";
import { describe, expect, it } from "vitest";

import {
  buildInvoiceReceiptEmail,
  formatInvoiceAmount,
  formatInvoicePeriod,
  type InvoiceReceiptInput,
  invoiceReceiptInputFromStripe,
  invoiceReceiptLocaleFromStripe,
} from "./invoice-receipt-email-shared";

const ORIGIN = "https://app.westara.io";
const sec = (iso: string) => Math.floor(Date.parse(iso) / 1000);

const INVOICE: InvoiceReceiptInput = {
  number: "WST-2026-0001",
  created: sec("2026-10-16T10:00:00Z"),
  periodStart: sec("2026-10-16T10:00:00Z"),
  periodEnd: sec("2026-11-15T10:00:00Z"),
  amountPaid: 1299,
  currency: "eur",
  hostedInvoiceUrl: "https://invoice.stripe.com/i/test?a=1&b=2",
  invoicePdfUrl: "https://pay.stripe.com/invoice/test/pdf?x=1&y=2",
  customerEmail: "max@example.com",
  customerName: "Max",
};

describe("invoice receipt mail", () => {
  it("formats amounts from minor units", () => {
    expect(formatInvoiceAmount(1299, "eur", "de").replace(/\u00a0/g, " ")).toBe(
      "12,99 €",
    );
    expect(formatInvoiceAmount(1299, "eur", "en")).toBe("€12.99");
  });

  it("formats a DE period within one year", () => {
    expect(
      formatInvoicePeriod(
        INVOICE.periodStart ?? 0,
        INVOICE.periodEnd ?? 0,
        "de",
      ),
    ).toBe("16.10.–15.11.2026");
  });

  it("lists the facts, escapes links and has one CTA", () => {
    const mail = buildInvoiceReceiptEmail({
      appOrigin: ORIGIN,
      locale: "de",
      invoice: INVOICE,
    });
    expect(mail.subject).toBe("Deine Rechnung von Westara");
    expect(mail.html).toContain("WST-2026-0001");
    expect(mail.html).toContain("Betrag (inkl. MwSt.)");
    expect(mail.html).toContain("16.10.2026");
    expect(mail.html).toContain(
      'href="https://pay.stripe.com/invoice/test/pdf?x=1&amp;y=2"',
    );
    expect(mail.html).toContain(
      'href="https://invoice.stripe.com/i/test?a=1&amp;b=2"',
    );
    expect(mail.html.match(/class="wst-cta"/g)?.length).toBe(1);
    expect(mail.html).toContain(`${ORIGIN}/settings/billing`);
    expect(mail.html).toContain('<html lang="de"');
    expect(mail.html).toContain("WST-2026-0001 ·");
    expect(mail.html).not.toContain("Hier findest du deine Rechnung.</div>");
    for (const fact of [
      "Rechnungsnummer: WST-2026-0001",
      "Datum: 16.10.2026",
      "Zeitraum: 16.10.–15.11.2026",
      "Rechnung als PDF: https://pay.stripe.com/invoice/test/pdf?x=1&y=2",
    ]) {
      expect(mail.text).toContain(fact);
    }
    expect(mail.text.replace(/\u00a0/g, " ")).toContain("12,99 €");
  });

  it("maps a Stripe invoice and defaults the locale to de", () => {
    const stripeInvoice = {
      number: "WST-1",
      created: 1,
      period_start: 2,
      period_end: 3,
      amount_paid: 500,
      currency: "eur",
      hosted_invoice_url: null,
      invoice_pdf: null,
      customer_email: "a@example.com",
      customer_name: null,
      customer: "cus_123",
      lines: { data: [] },
    } as unknown as Stripe.Invoice;
    const input = invoiceReceiptInputFromStripe(stripeInvoice);
    expect(input.amountPaid).toBe(500);
    expect(input.periodStart).toBe(2);
    expect(invoiceReceiptLocaleFromStripe(stripeInvoice)).toBe("de");
    const en = {
      ...stripeInvoice,
      customer: { id: "cus_1", preferred_locales: ["en"] },
    } as unknown as Stripe.Invoice;
    expect(invoiceReceiptLocaleFromStripe(en)).toBe("en");
  });

  it("says the file is missing and links billing when no http invoice url exists", () => {
    const mail = buildInvoiceReceiptEmail({
      appOrigin: ORIGIN,
      locale: "en",
      invoice: {
        ...INVOICE,
        hostedInvoiceUrl: "javascript:alert(1)",
        invoicePdfUrl: "not a url",
      },
    });
    expect(mail.html).not.toContain("javascript:");
    expect(mail.html).toContain("This email has no link to the invoice.");
    expect(mail.html.match(/class="wst-cta"/g)?.length).toBe(1);
    expect(mail.html).toContain(`${ORIGIN}/settings/billing`);
    expect(mail.html).toContain('<html lang="en"');
    expect(mail.text).toContain("This email has no link to the invoice.");
  });

  it("uses the PDF as the only button when the hosted invoice is missing", () => {
    const mail = buildInvoiceReceiptEmail({
      appOrigin: ORIGIN,
      locale: "de",
      invoice: { ...INVOICE, hostedInvoiceUrl: null },
    });
    expect(mail.html.match(/class="wst-cta"/g)?.length).toBe(1);
    expect(mail.html).toContain("Rechnung als PDF</a>");
    expect(mail.html).toContain(
      'href="https://pay.stripe.com/invoice/test/pdf?x=1&amp;y=2"',
    );
  });
});
