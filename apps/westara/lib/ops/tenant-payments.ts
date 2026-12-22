import "server-only";

import { and, desc, eq } from "drizzle-orm";

import {
  getBtcpayBaseUrl,
  getStripeSecretKey,
  isStripeConfigured,
} from "@/lib/billing/config";
import { getStripeClient, stripeIdMode } from "@/lib/billing/stripe-client";
import { resolveStripeAccountMode } from "@/lib/billing/stripe-mode";
import {
  stripeCustomerIdField,
  stripeIdForMode,
} from "@/lib/billing/stripe-mode-ids";
import { WITHDRAWAL_CONSENT_AUDIT_ACTION } from "@/lib/billing/withdrawal-consent-audit";
import { withServiceDb } from "@/lib/db";
import { householdBillingArchive } from "@/lib/db/billing-archive-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { auditLog, billingBtcpayInvoices, households } from "@/lib/db/schema";
import { logger } from "@/lib/logger";
import { buildBtcpayInvoiceUrl } from "@/lib/ops/billing-integration-shared";
import {
  buildStripeInvoiceDashboardUrl,
  isStripeTestModeFromSecretKey,
} from "@/lib/ops/stripe-links-shared";
import {
  mapBtcpayInvoiceToOpsEvent,
  mapStripeInvoiceToOpsEvent,
  mapWithdrawalConsentToOpsEvent,
  mergeOpsPaymentEvents,
  type OpsTenantPaymentEvent,
  type OpsTenantPaymentsSnapshot,
} from "@/lib/ops/tenant-payments-shared";

const STRIPE_INVOICE_LIMIT = 12;
const BTCPAY_INVOICE_LIMIT = 20;
const CONSENT_LIMIT = 20;

type ConsentMetadata = {
  planId?: unknown;
  paymentMethod?: unknown;
  mode?: unknown;
};

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

async function loadOpsTenantPaymentTimeline(input: {
  householdId: string;
  stripeCustomerId: string | null;
}): Promise<OpsTenantPaymentsSnapshot> {
  const { householdId, stripeCustomerId } = input;

  const [btcpayRows, consentRows] = await withServiceDb(async (db) => {
    const invoices = await db
      .select({
        id: billingBtcpayInvoices.id,
        btcpayInvoiceId: billingBtcpayInvoices.btcpayInvoiceId,
        createdAt: billingBtcpayInvoices.createdAt,
        status: billingBtcpayInvoices.status,
        kind: billingBtcpayInvoices.kind,
        planId: billingBtcpayInvoices.planId,
        amountCents: billingBtcpayInvoices.amountCents,
        currency: billingBtcpayInvoices.currency,
      })
      .from(billingBtcpayInvoices)
      .where(eq(billingBtcpayInvoices.householdId, householdId))
      .orderBy(desc(billingBtcpayInvoices.createdAt))
      .limit(BTCPAY_INVOICE_LIMIT);

    const consents = await db
      .select({
        id: auditLog.id,
        createdAt: auditLog.createdAt,
        metadata: auditLog.metadata,
      })
      .from(auditLog)
      .where(
        and(
          eq(auditLog.action, WITHDRAWAL_CONSENT_AUDIT_ACTION),
          eq(auditLog.entityId, householdId),
        ),
      )
      .orderBy(desc(auditLog.createdAt))
      .limit(CONSENT_LIMIT);

    return [invoices, consents] as const;
  });

  const btcpayBase = getBtcpayBaseUrl();
  const events: OpsTenantPaymentEvent[] = [
    ...btcpayRows.map((row) =>
      mapBtcpayInvoiceToOpsEvent({
        id: row.id,
        btcpayInvoiceId: row.btcpayInvoiceId,
        createdAt: row.createdAt,
        status: row.status,
        kind: row.kind,
        planId: row.planId,
        amountCents: row.amountCents,
        currency: row.currency,
        href: buildBtcpayInvoiceUrl(btcpayBase, row.btcpayInvoiceId),
      }),
    ),
    ...consentRows.map((row) => {
      const meta = (row.metadata ?? {}) as ConsentMetadata;
      return mapWithdrawalConsentToOpsEvent({
        id: row.id,
        createdAt: row.createdAt,
        planId: asString(meta.planId),
        paymentMethod: asString(meta.paymentMethod),
        mode: asString(meta.mode),
      });
    }),
  ];

  let stripeError: string | null = null;
  await resolveStripeAccountMode();
  if (stripeCustomerId?.trim() && isStripeConfigured()) {
    try {
      const stripe = getStripeClient();
      const listed = await stripe.invoices.list({
        customer: stripeCustomerId,
        limit: STRIPE_INVOICE_LIMIT,
      });
      const testMode = isStripeTestModeFromSecretKey(getStripeSecretKey());
      for (const invoice of listed.data) {
        events.push(
          mapStripeInvoiceToOpsEvent({
            id: invoice.id,
            createdUnix: invoice.created,
            status: invoice.status,
            amountPaidCents: invoice.amount_paid,
            amountDueCents: invoice.amount_due,
            currency: invoice.currency,
            billingReason: invoice.billing_reason ?? null,
            href: buildStripeInvoiceDashboardUrl(invoice.id, testMode),
          }),
        );
      }
    } catch (error) {
      stripeError = "Could not load Stripe invoices";
      logger.warn("ops.tenant_payments.stripe_list_failed", {
        householdId,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return {
    householdId,
    events: mergeOpsPaymentEvents(events),
    stripeError,
  };
}

export async function getOpsTenantPayments(
  householdId: string,
): Promise<OpsTenantPaymentsSnapshot | null> {
  const found = await withServiceDb(async (db) => {
    const [row] = await db
      .select({
        householdId: households.id,
        stripeCustomerId: householdBilling.stripeCustomerId,
        stripeCustomerIdSandbox: householdBilling.stripeCustomerIdSandbox,
      })
      .from(households)
      .leftJoin(
        householdBilling,
        eq(householdBilling.householdId, households.id),
      )
      .where(eq(households.id, householdId))
      .limit(1);
    return row ?? null;
  });

  if (!found) return null;

  await resolveStripeAccountMode();
  const customerField = stripeCustomerIdField(stripeIdMode());
  return loadOpsTenantPaymentTimeline({
    householdId,
    stripeCustomerId: found[customerField],
  });
}

/** Stripe invoices + consent for a deleted household — BTCPay rows are purged on delete. */
export async function getOpsArchivedTenantPayments(
  archiveId: string,
): Promise<OpsTenantPaymentsSnapshot | null> {
  const found = await withServiceDb(async (db) => {
    const [row] = await db
      .select({
        householdId: householdBillingArchive.householdId,
        stripeCustomerId: householdBillingArchive.stripeCustomerId,
        stripeCustomerIdSandbox:
          householdBillingArchive.stripeCustomerIdSandbox,
      })
      .from(householdBillingArchive)
      .where(eq(householdBillingArchive.id, archiveId))
      .limit(1);
    return row ?? null;
  });

  if (!found) return null;

  await resolveStripeAccountMode();
  return loadOpsTenantPaymentTimeline({
    householdId: found.householdId,
    stripeCustomerId: stripeIdForMode(found, stripeIdMode(), "customer"),
  });
}
