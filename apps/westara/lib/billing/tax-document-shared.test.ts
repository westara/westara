import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/logger", () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/lib/observability/report-exception", () => ({
  reportWarning: vi.fn(),
}));

import {
  creditNoteMoney,
  formatTaxDocumentNumber,
  ossEvidence,
  paidServicePeriod,
  SECTION_19_USTG_MARKER,
  section19InvoiceNote,
  splitInclusiveVatCents,
  stripeCreditNoteCreateParams,
  taxDocumentForExport,
  taxMoneyFromStripeTotals,
} from "@/lib/billing/tax-document-shared";
import { logger } from "@/lib/logger";
import { reportWarning } from "@/lib/observability/report-exception";

describe("tax documents", () => {
  beforeEach(() => {
    vi.mocked(logger.warn).mockClear();
    vi.mocked(reportWarning).mockClear();
  });

  it("records the gross price with no VAT under §19 UStG", () => {
    expect(splitInclusiveVatCents(1299)).toEqual({
      currency: "eur",
      netCents: 1299,
      vatCents: 0,
      grossCents: 1299,
      vatRateBps: 0,
      exemptionMarker: SECTION_19_USTG_MARKER,
    });
    expect(splitInclusiveVatCents(9900)).toMatchObject({
      netCents: 9900,
      vatCents: 0,
      grossCents: 9900,
      vatRateBps: 0,
      exemptionMarker: SECTION_19_USTG_MARKER,
    });
    expect(splitInclusiveVatCents(1799).vatCents).toBe(0);
    expect(splitInclusiveVatCents(13900).vatCents).toBe(0);
  });

  it("warns and records no VAT when Stripe reports tax", () => {
    expect(
      taxMoneyFromStripeTotals({
        currency: "eur",
        amountPaidCents: 1299,
        totalExcludingTaxCents: 1092,
        taxAmountCents: 207,
        taxableAmountCents: 1092,
      }),
    ).toEqual({
      currency: "eur",
      netCents: 1299,
      vatCents: 0,
      grossCents: 1299,
      vatRateBps: 0,
      exemptionMarker: SECTION_19_USTG_MARKER,
    });
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      "billing.stripe_tax_not_recorded",
      { taxAmountCents: 207 },
    );
    expect(reportWarning).toHaveBeenCalledTimes(1);
    expect(reportWarning).toHaveBeenCalledWith(
      "billing.stripe_tax_not_recorded",
      {
        route: "billing/tax-documents",
        tags: { alert: "billing.stripe_tax_not_recorded" },
        extras: { taxAmountCents: 207 },
      },
    );
  });

  it("records the amount paid when Stripe sends no tax", () => {
    expect(
      taxMoneyFromStripeTotals({
        currency: "EUR",
        amountPaidCents: 1299,
        totalExcludingTaxCents: null,
        taxAmountCents: null,
        taxableAmountCents: null,
      }),
    ).toMatchObject({
      netCents: 1299,
      vatCents: 0,
      vatRateBps: 0,
      exemptionMarker: SECTION_19_USTG_MARKER,
    });

    expect(
      taxMoneyFromStripeTotals({
        currency: "usd",
        amountPaidCents: 1299,
        totalExcludingTaxCents: null,
        taxAmountCents: null,
        taxableAmountCents: null,
      }),
    ).toBeNull();

    expect(
      taxMoneyFromStripeTotals({
        currency: "eur",
        amountPaidCents: 0,
        totalExcludingTaxCents: 0,
        taxAmountCents: 0,
        taxableAmountCents: 0,
      }),
    ).toBeNull();
    expect(logger.warn).not.toHaveBeenCalled();
    expect(reportWarning).not.toHaveBeenCalled();
  });

  it("stores two different OSS evidence kinds and drops invalid countries", () => {
    expect(
      ossEvidence([
        { kind: "billing_address", country: "de" },
        { kind: "billing_address", country: "fr" },
        { kind: "ip_country", country: "DE" },
        { kind: "payment_method_country", country: "XX" },
      ]),
    ).toEqual([
      { kind: "billing_address", country: "DE" },
      { kind: "ip_country", country: "DE" },
    ]);

    expect(ossEvidence([{ kind: "ip_country", country: "T1" }])).toEqual([]);
  });

  it("numbers documents on one continuous sequence", () => {
    expect(formatTaxDocumentNumber(1)).toBe("WR-000001");
    expect(formatTaxDocumentNumber(42)).toBe("WR-000042");
    expect(formatTaxDocumentNumber(1_000_000)).toBe("WR-1000000");
  });

  it("splits a refund at the invoice rate", () => {
    const invoice = splitInclusiveVatCents(9900);
    expect(creditNoteMoney(invoice, 4950)).toMatchObject({
      grossCents: 4950,
      vatCents: 0,
      vatRateBps: 0,
      exemptionMarker: SECTION_19_USTG_MARKER,
    });
    const note = creditNoteMoney(invoice, 4950);
    expect(note && note.netCents + note.vatCents).toBe(4950);
    expect(creditNoteMoney(invoice, 9901)).toBeNull();
  });

  it("states the §19 note in every locale", () => {
    expect(section19InvoiceNote("de")).toBe(
      "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.",
    );
    expect(section19InvoiceNote("de-DE")).toBe(section19InvoiceNote("de"));
    expect(section19InvoiceNote("en")).toBe(
      "No VAT is charged under § 19 UStG.",
    );
    expect(section19InvoiceNote("fr")).toContain("§ 19 UStG");
    expect(section19InvoiceNote("zz")).toBe(section19InvoiceNote("en"));
    for (const locale of [
      "en",
      "de",
      "es",
      "fr",
      "it",
      "pt",
      "nl",
      "da",
      "pl",
      "el",
      "ru",
    ]) {
      const note = section19InvoiceNote(locale);
      expect(note.length, locale).toBeGreaterThan(10);
      expect(note, locale).not.toMatch(/19\s*%/);
      expect(note, locale).not.toMatch(/inkl\.|incl\./i);
    }
  });

  it("exports a §19 row with the note and leaves a stored VAT row unchanged", () => {
    expect(
      taxDocumentForExport(
        {
          number: "WR-000010",
          netCents: 1299,
          vatCents: 0,
          grossCents: 1299,
          vatRateBps: 0,
        },
        "de",
      ),
    ).toEqual({
      number: "WR-000010",
      netCents: 1299,
      grossCents: 1299,
      exemptionMarker: SECTION_19_USTG_MARKER,
      note: "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.",
    });
    expect(
      taxDocumentForExport(
        {
          number: "WR-000011",
          netCents: 1799,
          vatCents: 0,
          grossCents: 1799,
          vatRateBps: 0,
        },
        "en",
      ).note,
    ).toBe("No VAT is charged under § 19 UStG.");
    expect(
      taxDocumentForExport({
        number: "WR-000001",
        netCents: 1092,
        vatCents: 207,
        grossCents: 1299,
        vatRateBps: 1900,
      }),
    ).toEqual({
      number: "WR-000001",
      netCents: 1092,
      vatCents: 207,
      grossCents: 1299,
      vatRateBps: 1900,
    });
  });

  it("links a credit note to the existing refund and does not email", () => {
    const params = stripeCreditNoteCreateParams({
      invoiceId: "in_test",
      refundId: "re_test",
      grossCents: 4950,
      documentNumber: "WR-000002",
    });
    expect(params.email_type).toBe("none");
    expect(params.refunds).toEqual([{ refund: "re_test", type: "refund" }]);
    expect(params).not.toHaveProperty("refund_amount");
    expect(params.memo).toBe(
      "WR-000002\nGemäß § 19 UStG wird keine Umsatzsteuer berechnet.",
    );
    expect(
      stripeCreditNoteCreateParams({
        invoiceId: "in_test",
        refundId: "re_test",
        grossCents: 4950,
        documentNumber: "WR-000003",
        note: section19InvoiceNote("fr"),
      }).memo,
    ).toContain(section19InvoiceNote("fr"));
  });

  it("prefers the subscription line period", () => {
    const period = paidServicePeriod({
      invoicePeriodStart: 1_000,
      invoicePeriodEnd: 2_000,
      linePeriodStart: 1_700_000_000,
      linePeriodEnd: 1_700_000_000 + 86_400,
    });
    expect(period.start?.getTime()).toBe(1_700_000_000_000);
    expect(period.end?.getTime()).toBe(1_700_086_400_000);
  });
});
