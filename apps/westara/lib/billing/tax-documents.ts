import "server-only";

import { and, eq, sql } from "drizzle-orm";
import type Stripe from "stripe";

import { isStripeConfigured } from "@/lib/billing/config";
import { getStripeClient } from "@/lib/billing/stripe-client";
import { resolveStripeAccountMode } from "@/lib/billing/stripe-mode";
import {
  countryFromMetadata,
  creditNoteMoney,
  OSS_BILLING_COUNTRY_METADATA_KEY,
  OSS_IP_COUNTRY_METADATA_KEY,
  type OssEvidence,
  ossEvidence,
  paidServicePeriod,
  section19InvoiceNoteFromFooter,
  splitInclusiveVatCents,
  stripeCreditNoteCreateParams,
  type TaxMoney,
  taxMoneyFromStripeTotals,
} from "@/lib/billing/tax-document-shared";
import { householdIdFromMetadata } from "@/lib/billing/webhook-routing-shared";
import { type CaptainDb, withServiceDb } from "@/lib/db";
import { billingTaxDocuments } from "@/lib/db/billing-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { logger } from "@/lib/logger";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type TaxDocumentRow = {
  id: string;
  number: string;
  stripeCreditNoteId: string | null;
  evidenceAKind: string | null;
  evidenceACountry: string | null;
  evidenceBKind: string | null;
  evidenceBCountry: string | null;
};

type NewTaxDocument = {
  householdId: string;
  kind: "invoice" | "credit_note";
  rail: "stripe" | "btcpay";
  sourceId: string;
  money: TaxMoney;
  periodStart: Date | null;
  periodEnd: Date | null;
  evidence: OssEvidence[];
  relatedDocumentId: string | null;
};

function isUuid(value: string | null | undefined): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  if ("code" in error && (error as { code?: string }).code === "23505") {
    return true;
  }
  const cause =
    "cause" in error ? (error as { cause?: unknown }).cause : undefined;
  if (cause == null || typeof cause !== "object") return false;
  return "code" in cause && (cause as { code?: string }).code === "23505";
}

function sqlTimestamp(value: Date | null) {
  return value ? sql`${value}::timestamptz` : sql`null`;
}

function sqlUuid(value: string | null) {
  return value ? sql`${value}::uuid` : sql`null`;
}

async function findTaxDocument(
  db: CaptainDb,
  key: { rail: string; kind: string; sourceId: string },
): Promise<TaxDocumentRow | null> {
  const [row] = await db
    .select({
      id: billingTaxDocuments.id,
      number: billingTaxDocuments.number,
      stripeCreditNoteId: billingTaxDocuments.stripeCreditNoteId,
      evidenceAKind: billingTaxDocuments.evidenceAKind,
      evidenceACountry: billingTaxDocuments.evidenceACountry,
      evidenceBKind: billingTaxDocuments.evidenceBKind,
      evidenceBCountry: billingTaxDocuments.evidenceBCountry,
    })
    .from(billingTaxDocuments)
    .where(
      and(
        eq(billingTaxDocuments.rail, key.rail),
        eq(billingTaxDocuments.kind, key.kind),
        eq(billingTaxDocuments.sourceId, key.sourceId),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** Allocate the next WR- number, or return the row already stored for this source. */
async function insertTaxDocument(
  input: NewTaxDocument,
): Promise<TaxDocumentRow | null> {
  if (!isUuid(input.householdId)) return null;
  if (input.sourceId.length < 1 || input.sourceId.length > 200) return null;
  if (input.kind === "credit_note" && !isUuid(input.relatedDocumentId)) {
    return null;
  }
  const evidenceA = input.evidence[0] ?? null;
  const evidenceB = input.evidence[1] ?? null;
  const key = {
    rail: input.rail,
    kind: input.kind,
    sourceId: input.sourceId,
  };

  return withServiceDb(async (db) =>
    db.transaction(async (tx) => {
      const lockKey = `billing-tax:${input.rail}:${input.kind}:${input.sourceId}`;
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);
      const existing = await findTaxDocument(tx, key);
      if (existing) return existing;
      try {
        await tx.execute(sql`
          INSERT INTO billing_tax_documents (
            household_id, kind, seq, number, rail, source_id, currency,
            net_cents, vat_cents, gross_cents, vat_rate_bps,
            period_start, period_end,
            evidence_a_kind, evidence_a_country,
            evidence_b_kind, evidence_b_country,
            related_document_id
          )
          SELECT
            ${input.householdId}::uuid,
            ${input.kind},
            allocated.seq,
            'WR-' || lpad(allocated.seq::text, 6, '0'),
            ${input.rail},
            ${input.sourceId},
            'eur',
            ${input.money.netCents},
            ${input.money.vatCents},
            ${input.money.grossCents},
            ${input.money.vatRateBps},
            ${sqlTimestamp(input.periodStart)},
            ${sqlTimestamp(input.periodEnd)},
            ${evidenceA?.kind ?? null},
            ${evidenceA?.country ?? null},
            ${evidenceB?.kind ?? null},
            ${evidenceB?.country ?? null},
            ${sqlUuid(input.relatedDocumentId)}
          FROM (SELECT nextval('billing_tax_document_seq') AS seq) AS allocated
        `);
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }
      return findTaxDocument(tx, key);
    }),
  );
}

function stripeInvoiceTaxCents(invoice: Stripe.Invoice): number | null {
  const rows = invoice.total_taxes;
  if (!rows?.length) return null;
  let sum = 0;
  for (const row of rows) sum += row.amount;
  return sum;
}

function stripeInvoiceMoney(invoice: Stripe.Invoice): TaxMoney | null {
  return taxMoneyFromStripeTotals({
    currency: invoice.currency,
    amountPaidCents: invoice.amount_paid,
    taxAmountCents: stripeInvoiceTaxCents(invoice),
  });
}

function stripeInvoiceEvidence(
  invoice: Stripe.Invoice,
  ipCountry: string | null,
): OssEvidence[] {
  return ossEvidence([
    {
      kind: "billing_address",
      country: invoice.customer_address?.country ?? null,
    },
    { kind: "ip_country", country: ipCountry },
  ]);
}

function storedEvidence(row: TaxDocumentRow): OssEvidence[] {
  const slots = [
    { kind: row.evidenceAKind, country: row.evidenceACountry },
    { kind: row.evidenceBKind, country: row.evidenceBCountry },
  ];
  return ossEvidence(
    slots.flatMap((slot) =>
      slot.kind === "billing_address" ||
      slot.kind === "ip_country" ||
      slot.kind === "payment_method_country"
        ? [{ kind: slot.kind, country: slot.country }]
        : [],
    ),
  );
}

function stripeInvoicePeriod(invoice: Stripe.Invoice): {
  start: Date | null;
  end: Date | null;
} {
  const line = invoice.lines?.data.find(
    (row) => row.period?.start != null && row.period?.end != null,
  );
  return paidServicePeriod({
    invoicePeriodStart: invoice.period_start,
    invoicePeriodEnd: invoice.period_end,
    linePeriodStart: line?.period?.start ?? null,
    linePeriodEnd: line?.period?.end ?? null,
  });
}

export async function recordPaidStripeInvoiceSafe(input: {
  householdId: string;
  invoice: Stripe.Invoice;
  ipCountry: string | null;
}): Promise<void> {
  try {
    const sourceId = input.invoice.id?.trim();
    const money = stripeInvoiceMoney(input.invoice);
    if (!sourceId || !money) return;
    const period = stripeInvoicePeriod(input.invoice);
    await insertTaxDocument({
      householdId: input.householdId,
      kind: "invoice",
      rail: "stripe",
      sourceId,
      money,
      periodStart: period.start,
      periodEnd: period.end,
      evidence: stripeInvoiceEvidence(input.invoice, input.ipCountry),
      relatedDocumentId: null,
    });
  } catch (error) {
    logger.warn("billing.tax_document.invoice_failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
  }
}

export async function recordPaidBtcpayInvoiceSafe(input: {
  householdId: string;
  sourceId: string;
  grossCents: number;
  currency: string;
  periodStart: Date | null;
  periodEnd: Date | null;
  metadata: unknown;
}): Promise<void> {
  try {
    if (input.currency.trim().toUpperCase() !== "EUR") return;
    if (!Number.isInteger(input.grossCents) || input.grossCents <= 0) return;
    const sourceId = input.sourceId.trim();
    if (!sourceId) return;
    await insertTaxDocument({
      householdId: input.householdId,
      kind: "invoice",
      rail: "btcpay",
      sourceId,
      money: splitInclusiveVatCents(input.grossCents),
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      evidence: ossEvidence([
        {
          kind: "billing_address",
          country: countryFromMetadata(
            input.metadata,
            OSS_BILLING_COUNTRY_METADATA_KEY,
          ),
        },
        {
          kind: "ip_country",
          country: countryFromMetadata(
            input.metadata,
            OSS_IP_COUNTRY_METADATA_KEY,
          ),
        },
      ]),
      relatedDocumentId: null,
    });
  } catch (error) {
    logger.warn("billing.tax_document.invoice_failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
  }
}

async function householdIdForStripeRefund(
  invoice: Stripe.Invoice,
  subscriptionId: string,
): Promise<string | null> {
  const fromInvoice =
    householdIdFromMetadata(invoice.metadata) ??
    householdIdFromMetadata(
      invoice.parent?.subscription_details?.metadata ?? null,
    );
  if (isUuid(fromInvoice)) return fromInvoice;
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({ householdId: householdBilling.householdId })
      .from(householdBilling)
      .where(eq(householdBilling.stripeSubscriptionId, subscriptionId))
      .limit(1);
    return row?.householdId ?? null;
  });
}

async function rememberStripeCreditNote(
  documentId: string,
  stripeCreditNoteId: string,
): Promise<void> {
  await withServiceDb(async (db) => {
    await db
      .update(billingTaxDocuments)
      .set({ stripeCreditNoteId })
      .where(eq(billingTaxDocuments.id, documentId));
  });
}

export async function recordStripeRefundCreditNoteSafe(input: {
  invoice: Stripe.Invoice;
  subscriptionId: string;
  refundId: string;
  refundCents: number;
  currency: string;
}): Promise<void> {
  try {
    const invoiceId = input.invoice.id?.trim();
    const refundId = input.refundId.trim();
    if (!invoiceId || !refundId) return;
    if (input.currency.trim().toLowerCase() !== "eur") return;
    const invoiceMoney = stripeInvoiceMoney(input.invoice);
    if (!invoiceMoney) return;
    const money = creditNoteMoney(invoiceMoney, input.refundCents);
    if (!money) return;
    const householdId = await householdIdForStripeRefund(
      input.invoice,
      input.subscriptionId,
    );
    if (!householdId) return;

    const period = stripeInvoicePeriod(input.invoice);
    const invoiceDocument = await insertTaxDocument({
      householdId,
      kind: "invoice",
      rail: "stripe",
      sourceId: invoiceId,
      money: invoiceMoney,
      periodStart: period.start,
      periodEnd: period.end,
      evidence: stripeInvoiceEvidence(input.invoice, null),
      relatedDocumentId: null,
    });
    if (!invoiceDocument) return;

    const credit = await insertTaxDocument({
      householdId,
      kind: "credit_note",
      rail: "stripe",
      sourceId: refundId,
      money,
      periodStart: period.start,
      periodEnd: period.end,
      evidence: storedEvidence(invoiceDocument),
      relatedDocumentId: invoiceDocument.id,
    });
    if (!credit || credit.stripeCreditNoteId) return;
    await resolveStripeAccountMode();
    if (!isStripeConfigured()) return;

    const stripe = getStripeClient();
    const created = await stripe.creditNotes.create(
      stripeCreditNoteCreateParams({
        invoiceId,
        refundId,
        grossCents: money.grossCents,
        documentNumber: credit.number,
        note: section19InvoiceNoteFromFooter(input.invoice.footer),
      }),
      { idempotencyKey: `tax-credit-note:${refundId}` },
    );
    if (created.id) await rememberStripeCreditNote(credit.id, created.id);
  } catch (error) {
    logger.warn("billing.tax_credit_note.failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
  }
}
