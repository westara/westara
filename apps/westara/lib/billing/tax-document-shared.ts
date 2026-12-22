/**
 * Tax documents for paid SaaS periods. One number sequence for Stripe and BTCPay.
 * Westara GbR is a Kleinunternehmer under §19 UStG: new rows record no VAT.
 * Existing rows are left as stored.
 */

import { logger } from "@/lib/logger";
import { reportWarning } from "@/lib/observability/report-exception";

const STRIPE_TAX_NOT_RECORDED = "billing.stripe_tax_not_recorded";

/** Stored meaning of vat_cents=0 and vat_rate_bps=0 on new documents. */
export const SECTION_19_USTG_MARKER = "§19 UStG" as const;

/**
 * Sentence printed on invoices and credit notes. German is the statutory
 * wording. Other locales say the same thing for the captain's language.
 */
const SECTION_19_INVOICE_NOTES = {
  de: "Gemäß § 19 UStG wird keine Umsatzsteuer berechnet.",
  en: "No VAT is charged under § 19 UStG.",
  da: "Der opkræves ingen moms i henhold til § 19 UStG.",
  el: "Δεν υπολογίζεται ΦΠΑ σύμφωνα με το § 19 UStG.",
  es: "Conforme al § 19 UStG no se calcula el IVA.",
  fr: "Conformément au § 19 UStG, aucune TVA n'est facturée.",
  it: "Ai sensi del § 19 UStG non viene addebitata l'IVA.",
  nl: "Op grond van § 19 UStG wordt geen btw berekend.",
  pl: "Zgodnie z § 19 UStG nie nalicza się VAT.",
  pt: "Nos termos do § 19 UStG não é cobrado IVA.",
  ru: "Согласно § 19 UStG НДС не начисляется.",
} as const;

export type Section19InvoiceLocale = keyof typeof SECTION_19_INVOICE_NOTES;

export function section19InvoiceNote(
  locale: string | null | undefined,
): string {
  const base = locale?.trim().toLowerCase().split("-")[0] ?? "";
  if (base in SECTION_19_INVOICE_NOTES) {
    return SECTION_19_INVOICE_NOTES[base as Section19InvoiceLocale];
  }
  return SECTION_19_INVOICE_NOTES.en;
}

/** Keep a footer that is already one of our sentences; otherwise the German one. */
export function section19InvoiceNoteFromFooter(
  footer: string | null | undefined,
): string {
  const trimmed = footer?.trim() ?? "";
  const known = Object.values(SECTION_19_INVOICE_NOTES).find(
    (note) => note === trimmed,
  );
  return known ?? SECTION_19_INVOICE_NOTES.de;
}

/** Checkout stores the Vercel country header here. It is a country code, not an IP. */
export const OSS_IP_COUNTRY_METADATA_KEY = "oss_ip_country";

/** Optional second country the buyer stated. Stripe Checkout uses the billing address instead. */
export const OSS_BILLING_COUNTRY_METADATA_KEY = "oss_billing_country";

export const OSS_EVIDENCE_KINDS = [
  "billing_address",
  "payment_method_country",
  "ip_country",
] as const;

export type OssEvidenceKind = (typeof OSS_EVIDENCE_KINDS)[number];

export type OssEvidence = {
  kind: OssEvidenceKind;
  country: string;
};

export type TaxMoney = {
  currency: "eur";
  netCents: number;
  vatCents: number;
  grossCents: number;
  vatRateBps: number;
  /** §19 UStG when no VAT is charged. Null when a real tax amount is recorded. */
  exemptionMarker: typeof SECTION_19_USTG_MARKER | null;
};

export function formatTaxDocumentNumber(seq: number): string {
  if (!Number.isInteger(seq) || seq < 1) {
    throw new Error("TAX_DOCUMENT_SEQ_INVALID");
  }
  return `WR-${String(seq).padStart(6, "0")}`;
}

export function normalizeTaxCountry(
  value: string | null | undefined,
): string | null {
  const country = value?.trim().toUpperCase() ?? "";
  if (!/^[A-Z]{2}$/.test(country) || country === "XX" || country === "T1") {
    return null;
  }
  return country;
}

export function countryFromMetadata(
  metadata: unknown,
  key: string,
): string | null {
  if (!metadata || typeof metadata !== "object") return null;
  const raw = (metadata as Record<string, unknown>)[key];
  return normalizeTaxCountry(typeof raw === "string" ? raw : null);
}

/**
 * Up to two OSS location pieces. Same country is allowed. Same kind is not.
 * Nothing is invented when a source is missing.
 */
export function ossEvidence(
  candidates: Array<{
    kind: OssEvidenceKind;
    country: string | null | undefined;
  }>,
): OssEvidence[] {
  const out: OssEvidence[] = [];
  const seen = new Set<OssEvidenceKind>();
  for (const candidate of candidates) {
    if (seen.has(candidate.kind)) continue;
    const country = normalizeTaxCountry(candidate.country);
    if (!country) continue;
    seen.add(candidate.kind);
    out.push({ kind: candidate.kind, country });
    if (out.length === 2) break;
  }
  return out;
}

/** Amount paid, with no VAT. The price is the price under §19 UStG. */
export function splitInclusiveVatCents(grossCents: number): TaxMoney {
  if (!Number.isInteger(grossCents) || grossCents <= 0) {
    throw new Error("TAX_GROSS_INVALID");
  }
  return {
    currency: "eur",
    netCents: grossCents,
    vatCents: 0,
    grossCents,
    vatRateBps: 0,
    exemptionMarker: SECTION_19_USTG_MARKER,
  };
}

/**
 * Export shape. A §19 row (no VAT stored) has no VAT line.
 * Rows that already store VAT keep those amounts. Nothing is written back.
 */
export function taxDocumentForExport<
  T extends { vatCents: number; vatRateBps: number },
>(
  row: T,
  locale?: string | null,
): Omit<T, "vatCents" | "vatRateBps"> & {
  vatCents?: number;
  vatRateBps?: number;
  exemptionMarker?: typeof SECTION_19_USTG_MARKER;
  note?: string;
} {
  if (row.vatCents === 0 && row.vatRateBps === 0) {
    const { vatCents: _vatCents, vatRateBps: _vatRateBps, ...rest } = row;
    return {
      ...rest,
      exemptionMarker: SECTION_19_USTG_MARKER,
      note: section19InvoiceNote(locale),
    };
  }
  return row;
}

/**
 * Amount paid in EUR, with no VAT. A Stripe tax breakdown is not recorded:
 * §19 UStG does not charge or store VAT. A positive tax amount is warned
 * and still stored as 0.
 */
export function taxMoneyFromStripeTotals(input: {
  currency: string | null | undefined;
  amountPaidCents: number | null | undefined;
  totalExcludingTaxCents?: number | null | undefined;
  taxAmountCents?: number | null | undefined;
  taxableAmountCents?: number | null | undefined;
}): TaxMoney | null {
  if (input.currency?.trim().toLowerCase() !== "eur") return null;
  const gross = input.amountPaidCents;
  if (typeof gross !== "number" || !Number.isInteger(gross) || gross <= 0) {
    return null;
  }
  const tax = input.taxAmountCents;
  if (typeof tax === "number" && tax > 0) {
    logger.warn(STRIPE_TAX_NOT_RECORDED, { taxAmountCents: tax });
    reportWarning(STRIPE_TAX_NOT_RECORDED, {
      route: "billing/tax-documents",
      tags: { alert: STRIPE_TAX_NOT_RECORDED },
      extras: { taxAmountCents: tax },
    });
  }
  return splitInclusiveVatCents(gross);
}

/** Credit the same rate as the invoice. Amounts stay non-negative. */
export function creditNoteMoney(
  invoice: TaxMoney,
  refundGrossCents: number,
): TaxMoney | null {
  if (!Number.isInteger(refundGrossCents) || refundGrossCents <= 0) {
    return null;
  }
  if (refundGrossCents > invoice.grossCents || invoice.grossCents <= 0) {
    return null;
  }
  const vatCents = Math.round(
    (refundGrossCents * invoice.vatCents) / invoice.grossCents,
  );
  const netCents = refundGrossCents - vatCents;
  if (netCents < 0 || vatCents < 0) return null;
  return {
    currency: "eur",
    netCents,
    vatCents,
    grossCents: refundGrossCents,
    vatRateBps: invoice.vatRateBps,
    exemptionMarker: invoice.exemptionMarker,
  };
}

export function paidServicePeriod(input: {
  invoicePeriodStart?: number | null;
  invoicePeriodEnd?: number | null;
  linePeriodStart?: number | null;
  linePeriodEnd?: number | null;
}): { start: Date | null; end: Date | null } {
  const line =
    typeof input.linePeriodStart === "number" &&
    typeof input.linePeriodEnd === "number" &&
    input.linePeriodEnd > input.linePeriodStart
      ? { start: input.linePeriodStart, end: input.linePeriodEnd }
      : null;
  const invoice =
    typeof input.invoicePeriodStart === "number" &&
    typeof input.invoicePeriodEnd === "number" &&
    input.invoicePeriodEnd > input.invoicePeriodStart
      ? { start: input.invoicePeriodStart, end: input.invoicePeriodEnd }
      : null;
  const chosen = line ?? invoice;
  if (!chosen) return { start: null, end: null };
  return {
    start: new Date(chosen.start * 1000),
    end: new Date(chosen.end * 1000),
  };
}

/**
 * Link an existing refund. `refund_amount` is omitted so Stripe does not
 * refund the charge a second time. No customer email.
 */
export function stripeCreditNoteCreateParams(input: {
  invoiceId: string;
  refundId: string;
  grossCents: number;
  documentNumber: string;
  /** Invoice footer already shown to the customer, when it is our §19 sentence. */
  note?: string | null;
}): {
  invoice: string;
  amount: number;
  refunds: Array<{ refund: string; type: "refund" }>;
  reason: "order_change";
  email_type: "none";
  memo: string;
  metadata: { westara_number: string };
} {
  const note = input.note?.trim() || section19InvoiceNote("de");
  return {
    invoice: input.invoiceId,
    amount: input.grossCents,
    refunds: [{ refund: input.refundId, type: "refund" }],
    reason: "order_change",
    email_type: "none",
    memo: `${input.documentNumber}\n${note}`,
    metadata: { westara_number: input.documentNumber },
  };
}
