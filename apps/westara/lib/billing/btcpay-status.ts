import "server-only";

import { and, desc, eq, inArray } from "drizzle-orm";
import {
  activateSubscriptionFromBtcpayInvoice,
  markBtcpayInvoiceFailed,
  markBtcpayInvoiceProcessing,
} from "@/lib/billing/btcpay-activate";
import {
  activateBtcpayInvoicePaymentMethod,
  getBtcpayInvoice,
  listBtcpayInvoicePaymentMethods,
} from "@/lib/billing/btcpay-client";
import {
  type BtcpayCheckoutPaymentView,
  type BtcpayCheckoutPublicStatus,
  collectInactiveBtcpayPaymentMethodIds,
  isBillingPaymentMethod,
  mapBtcpayPaymentMethods,
  mapBtcpayRemoteStatus,
} from "@/lib/billing/btcpay-shared";
import {
  hasBtcpayCredentials,
  isBtcpayConfigured,
  isStripeConfigured,
  isSubscriptionBillingEnabled,
} from "@/lib/billing/config";
import { withServiceDb } from "@/lib/db";
import { billingBtcpayInvoices } from "@/lib/db/billing-schema";
import { getPrimaryHouseholdForUser } from "@/lib/entitlements/household";

export async function getBtcpayInvoicePublicStatus(input: {
  userId: string;
  invoiceId: string;
}): Promise<BtcpayCheckoutPublicStatus | null> {
  const household = await getPrimaryHouseholdForUser(input.userId);
  if (!household) return null;

  const invoiceId = input.invoiceId.trim();
  if (!invoiceId) return null;

  const row = await withServiceDb(async (db) => {
    const [existing] = await db
      .select({
        btcpayInvoiceId: billingBtcpayInvoices.btcpayInvoiceId,
        status: billingBtcpayInvoices.status,
        planId: billingBtcpayInvoices.planId,
        checkoutUrl: billingBtcpayInvoices.checkoutUrl,
        amountCents: billingBtcpayInvoices.amountCents,
        currency: billingBtcpayInvoices.currency,
        householdId: billingBtcpayInvoices.householdId,
      })
      .from(billingBtcpayInvoices)
      .where(eq(billingBtcpayInvoices.btcpayInvoiceId, invoiceId))
      .limit(1);
    return existing ?? null;
  });

  if (!row || row.householdId !== household.id) return null;

  let status = mapBtcpayRemoteStatus(row.status);
  // Use credentials (not kill switch) so in-flight invoices still settle via poll
  // when BTCPAY_ENABLED=false.
  if (
    hasBtcpayCredentials() &&
    (status === "pending" || status === "processing")
  ) {
    try {
      const remote = await getBtcpayInvoice(invoiceId);
      if (remote) {
        const remoteStatus = mapBtcpayRemoteStatus(remote.status);
        if (remoteStatus === "settled") {
          const activated =
            await activateSubscriptionFromBtcpayInvoice(invoiceId);
          // Only report settled when Domain actually applied (or already had).
          // Permanent mismatch must not flip the waiting UI to "paid".
          if (activated.applied || activated.alreadySettled) {
            status = "settled";
          }
        } else if (remoteStatus !== status) {
          status = remoteStatus;
          if (remoteStatus === "expired" || remoteStatus === "invalid") {
            await markBtcpayInvoiceFailed(invoiceId, remoteStatus);
          } else if (remoteStatus === "processing") {
            await markBtcpayInvoiceProcessing(invoiceId);
          }
        }
      }
    } catch {
      // Status poll must not fail the UI hard.
    }
  }

  return {
    invoiceId: row.btcpayInvoiceId,
    status,
    planId: row.planId,
    checkoutUrl: row.checkoutUrl,
    amountCents: row.amountCents,
    currency: row.currency || "EUR",
    settled: status === "settled",
    failed: status === "expired" || status === "invalid",
  };
}

/** Latest open checkout/renewal invoice for this household, if any. */
export async function findLatestOpenBtcpayInvoiceId(
  householdId: string,
): Promise<string | null> {
  const id = householdId.trim();
  if (!id) return null;
  const row = await withServiceDb(async (db) => {
    const [existing] = await db
      .select({
        btcpayInvoiceId: billingBtcpayInvoices.btcpayInvoiceId,
      })
      .from(billingBtcpayInvoices)
      .where(
        and(
          eq(billingBtcpayInvoices.householdId, id),
          inArray(billingBtcpayInvoices.status, ["pending", "processing"]),
        ),
      )
      .orderBy(desc(billingBtcpayInvoices.createdAt))
      .limit(1);
    return existing ?? null;
  });
  return row?.btcpayInvoiceId?.trim() || null;
}

/**
 * Status plus Greenfield payment methods for the in-app pay surface.
 * Methods are best-effort — empty array still lets the UI show Back + hosted fallback.
 */
export async function getBtcpayCheckoutPaymentView(input: {
  userId: string;
  invoiceId: string;
}): Promise<BtcpayCheckoutPaymentView | null> {
  const status = await getBtcpayInvoicePublicStatus(input);
  if (!status) return null;

  let methods: BtcpayCheckoutPaymentView["methods"] = [];
  if (
    hasBtcpayCredentials() &&
    (status.status === "pending" || status.status === "processing")
  ) {
    try {
      let raw = await listBtcpayInvoicePaymentMethods(status.invoiceId);
      const inactive = collectInactiveBtcpayPaymentMethodIds(raw);
      if (inactive.length > 0) {
        await Promise.all(
          inactive.map((methodId) =>
            activateBtcpayInvoicePaymentMethod(status.invoiceId, methodId),
          ),
        );
        raw = await listBtcpayInvoicePaymentMethods(status.invoiceId);
      }
      methods = mapBtcpayPaymentMethods(raw);
    } catch {
      // Pay page must still render Back + amount + hosted fallback.
    }
  }

  return { ...status, methods };
}

export function buildPaymentRailFlags(): {
  stripeConfigured: boolean;
  btcpayConfigured: boolean;
  subscriptionsEnabled: boolean;
} {
  return {
    stripeConfigured: isStripeConfigured(),
    btcpayConfigured: isBtcpayConfigured(),
    subscriptionsEnabled: isSubscriptionBillingEnabled(),
  };
}

export function paymentMethodFromBilling(
  value: string | null | undefined,
): "stripe" | "btcpay" | null {
  return isBillingPaymentMethod(value) ? value : null;
}
