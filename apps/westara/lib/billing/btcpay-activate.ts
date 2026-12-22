import "server-only";

import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import type { BillingCheckoutSource } from "@/lib/billing/billing-analytics";
import { logBillingSubscriptionTransition } from "@/lib/billing/billing-analytics";
import {
  getBtcpayInvoice,
  markBtcpayInvoiceInvalid,
} from "@/lib/billing/btcpay-client";
import { BtcpayActivateError } from "@/lib/billing/btcpay-errors";
import {
  btcpayInvoiceMatchesAttempt,
  isBtcpayVerifyRetryableReason,
  nextSubscriptionPeriodEnd,
} from "@/lib/billing/btcpay-shared";
import { hasBtcpayCredentials } from "@/lib/billing/config";
import { isComplimentaryBillingMode } from "@/lib/billing/signup-trial-shared";
import {
  isSaasBillingPlanId,
  isSovereignBillingPlanId,
  shouldApplyStripePatchToCompedHousehold,
} from "@/lib/billing/subscription-sync-shared";
import { isSaasPlanId } from "@/lib/billing/subscriptions-shared";
import { recordPaidBtcpayInvoiceSafe } from "@/lib/billing/tax-documents";
import { withServiceDb } from "@/lib/db";
import { billingBtcpayInvoices } from "@/lib/db/billing-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { notDemoHouseholdSql } from "@/lib/demo/not-demo-tenant-sql";
import type { PlanId } from "@/lib/entitlements/catalog-shared";
import { parsePlanId } from "@/lib/entitlements/household";
import { revalidateEntitlementsForHousehold } from "@/lib/entitlements/invalidate-entitlements-cache";
import { logger } from "@/lib/logger";

export type BtcpayActivateResult = {
  applied: boolean;
  alreadySettled: boolean;
};

/**
 * Domain activation when a BTCPay invoice is settled.
 * Verifies Greenfield first; permanent mismatches do not retry;
 * transient failures throw BtcpayActivateError(retryable) so webhook claim releases.
 *
 * Settlement locks the invoice row (FOR UPDATE), reads household period end
 * under lock, then updates household_billing + invoice in one transaction so
 * concurrent webhooks cannot double-extend the period.
 */
export async function activateSubscriptionFromBtcpayInvoice(
  btcpayInvoiceId: string,
): Promise<BtcpayActivateResult> {
  const invoiceId = btcpayInvoiceId.trim();
  if (!invoiceId) {
    return { applied: false, alreadySettled: false };
  }

  const row = await withServiceDb(async (db) => {
    const [existing] = await db
      .select({
        id: billingBtcpayInvoices.id,
        householdId: billingBtcpayInvoices.householdId,
        planId: billingBtcpayInvoices.planId,
        status: billingBtcpayInvoices.status,
        periodDays: billingBtcpayInvoices.periodDays,
        periodStart: billingBtcpayInvoices.periodStart,
        periodEnd: billingBtcpayInvoices.periodEnd,
        metadata: billingBtcpayInvoices.metadata,
        amountCents: billingBtcpayInvoices.amountCents,
        currency: billingBtcpayInvoices.currency,
        settledAt: billingBtcpayInvoices.settledAt,
      })
      .from(billingBtcpayInvoices)
      .where(eq(billingBtcpayInvoices.btcpayInvoiceId, invoiceId))
      .limit(1);
    return existing ?? null;
  });

  if (!row) {
    // Checkout creates the remote invoice before the local row is committed.
    // Soft-return would keep the webhook claim and permanently drop paid activation.
    logger.warn("btcpay.invoice.unknown", { invoiceId });
    throw new BtcpayActivateError("INVOICE_UNKNOWN", true);
  }

  if (row.status === "settled" && row.settledAt) {
    await recordPaidBtcpayInvoiceSafe({
      householdId: row.householdId,
      sourceId: invoiceId,
      grossCents: row.amountCents,
      currency: row.currency,
      periodStart: row.periodStart ?? null,
      periodEnd: row.periodEnd,
      metadata: row.metadata,
    });
    return { applied: true, alreadySettled: true };
  }

  if (!isSaasPlanId(row.planId) || row.planId === "saas_free") {
    return { applied: false, alreadySettled: false };
  }

  // Settle uses credentials only so BTCPAY_ENABLED=false still honors paid invoices.
  if (!hasBtcpayCredentials()) {
    throw new BtcpayActivateError("BTCPAY_NOT_CONFIGURED", true);
  }

  let remote: Awaited<ReturnType<typeof getBtcpayInvoice>>;
  try {
    remote = await getBtcpayInvoice(invoiceId);
  } catch (error) {
    logger.warn("btcpay.invoice.verify_fetch_failed", {
      invoiceId,
      error: error instanceof Error ? error.message : "unknown",
    });
    throw new BtcpayActivateError("VERIFY_FETCH_FAILED", true);
  }

  if (!remote) {
    throw new BtcpayActivateError("VERIFY_FETCH_FAILED", true);
  }

  const match = btcpayInvoiceMatchesAttempt({
    remoteAmount: remote.amount,
    remoteCurrency: remote.currency,
    remoteStatus: remote.status,
    remoteMetadata: remote.metadata,
    expectedAmountCents: row.amountCents,
    expectedCurrency: row.currency,
    expectedHouseholdId: row.householdId,
    expectedPlanId: row.planId,
    requireSettledStatus: true,
  });

  if (!match.ok) {
    if (isBtcpayVerifyRetryableReason(match.reason)) {
      throw new BtcpayActivateError(match.reason, true);
    }
    logger.error("btcpay.invoice.mismatch", {
      invoiceId,
      householdId: row.householdId,
      reason: match.reason,
    });
    // Permanent: do not throw — webhook claim stays so we stop redelivering bad data.
    return { applied: false, alreadySettled: false };
  }

  const planId = parsePlanId(row.planId) as PlanId;
  const upgradeSource =
    row.metadata &&
    typeof row.metadata === "object" &&
    "upgrade_source" in row.metadata
      ? String(
          (row.metadata as { upgrade_source?: string }).upgrade_source ?? "",
        )
      : undefined;

  const now = new Date();
  let wrote = false;
  let periodEndIso: string | null = null;
  let alreadySettled = false;

  const applied = await withServiceDb(async (db) =>
    db.transaction(async (tx) => {
      // Serialize concurrent settles for this invoice.
      await tx.execute(sql`
        SELECT 1
        FROM billing_btcpay_invoices
        WHERE btcpay_invoice_id = ${invoiceId}
        FOR UPDATE
      `);

      const [locked] = await tx
        .select({
          status: billingBtcpayInvoices.status,
          settledAt: billingBtcpayInvoices.settledAt,
          periodDays: billingBtcpayInvoices.periodDays,
          periodEnd: billingBtcpayInvoices.periodEnd,
        })
        .from(billingBtcpayInvoices)
        .where(eq(billingBtcpayInvoices.btcpayInvoiceId, invoiceId))
        .limit(1);

      if (!locked) return false;
      if (locked.status === "settled" && locked.settledAt) {
        alreadySettled = true;
        periodEndIso = locked.periodEnd?.toISOString() ?? null;
        return true;
      }

      // Lock household billing so period end is read under the same serial order.
      await tx.execute(sql`
        SELECT 1
        FROM household_billing
        WHERE household_id = ${row.householdId}::uuid
        FOR UPDATE
      `);

      const [existing] = await tx
        .select({
          planId: householdBilling.planId,
          billingMode: householdBilling.billingMode,
          subscriptionStatus: householdBilling.subscriptionStatus,
          currentPeriodEnd: householdBilling.currentPeriodEnd,
          isDemo: sql<boolean>`not (${notDemoHouseholdSql(sql`${householdBilling.householdId}`)})`,
        })
        .from(householdBilling)
        .where(eq(householdBilling.householdId, row.householdId))
        .limit(1);

      if (!existing) {
        // Missing row is unusual; retry so a concurrent bootstrap can finish.
        throw new BtcpayActivateError("HOUSEHOLD_BILLING_MISSING", true);
      }
      if (existing.isDemo) {
        logger.warn("btcpay.invoice.demo_tenant", {
          invoiceId,
          householdId: row.householdId,
        });
        return false;
      }
      if (isSovereignBillingPlanId(existing.planId)) {
        logger.error("btcpay.invoice.sovereign_household", {
          invoiceId,
          householdId: row.householdId,
        });
        return false;
      }
      if (!isSaasBillingPlanId(existing.planId)) {
        logger.error("btcpay.invoice.non_saas_household", {
          invoiceId,
          householdId: row.householdId,
          planId: existing.planId,
        });
        return false;
      }
      if (
        !shouldApplyStripePatchToCompedHousehold({
          billingMode: existing.billingMode,
          patchPlanId: planId,
          patchSubscriptionStatus: "active",
        })
      ) {
        logger.warn("btcpay.invoice.comped_protected", {
          invoiceId,
          householdId: row.householdId,
        });
        return false;
      }

      const periodEnd = nextSubscriptionPeriodEnd({
        now,
        priorPeriodEnd: existing.currentPeriodEnd ?? null,
        periodDays: locked.periodDays,
      });
      periodEndIso = periodEnd.toISOString();

      // Claim settle first — only the winner extends the household period.
      const marked = await tx
        .update(billingBtcpayInvoices)
        .set({
          status: "settled",
          periodStart: now,
          periodEnd,
          settledAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(billingBtcpayInvoices.btcpayInvoiceId, invoiceId),
            inArray(billingBtcpayInvoices.status, ["pending", "processing"]),
            isNull(billingBtcpayInvoices.settledAt),
          ),
        )
        .returning({ id: billingBtcpayInvoices.id });

      if (marked.length === 0) {
        alreadySettled = true;
        return true;
      }

      const clearingComped = isComplimentaryBillingMode(existing.billingMode);
      const priorPlanId = parsePlanId(existing.planId);
      const priorStatus = existing.subscriptionStatus;

      await tx
        .update(householdBilling)
        .set({
          planId,
          billingMode: "subscription",
          subscriptionStatus: "active",
          currentPeriodEnd: periodEnd,
          paymentMethod: "btcpay",
          btcpayInvoiceId: invoiceId,
          stripeSubscriptionId: null,
          ...(clearingComped ? { compedUntil: null, compedNote: null } : {}),
          updatedAt: now,
        })
        .where(eq(householdBilling.householdId, row.householdId));

      if (priorPlanId !== planId || priorStatus !== "active") {
        logBillingSubscriptionTransition({
          householdId: row.householdId,
          priorPlanId,
          priorStatus,
          nextPlanId: planId,
          nextStatus: "active",
          upgradeSource: upgradeSource as BillingCheckoutSource | undefined,
        });
      }

      wrote = true;
      return true;
    }),
  );

  if (wrote) {
    await revalidateEntitlementsForHousehold(row.householdId);
    await abandonOtherOpenBtcpayInvoices({
      householdId: row.householdId,
      exceptInvoiceId: invoiceId,
    });
  }

  if (wrote && periodEndIso) {
    await recordPaidBtcpayInvoiceSafe({
      householdId: row.householdId,
      sourceId: invoiceId,
      grossCents: row.amountCents,
      currency: row.currency,
      periodStart: now,
      periodEnd: new Date(periodEndIso),
      metadata: row.metadata,
    });
  }

  logger.info("btcpay.invoice.settled", {
    householdId: row.householdId,
    planId,
    invoiceId,
    applied,
    alreadySettled,
    periodEnd: periodEndIso,
  });

  return { applied, alreadySettled };
}

/** Invalidate leftover open invoices so a later settle cannot flip the plan. */
export async function abandonOtherOpenBtcpayInvoices(input: {
  householdId: string;
  exceptInvoiceId?: string | null;
}): Promise<void> {
  const except = input.exceptInvoiceId?.trim() || null;
  const open = await withServiceDb(async (db) =>
    db
      .select({
        btcpayInvoiceId: billingBtcpayInvoices.btcpayInvoiceId,
      })
      .from(billingBtcpayInvoices)
      .where(
        and(
          eq(billingBtcpayInvoices.householdId, input.householdId),
          inArray(billingBtcpayInvoices.status, ["pending", "processing"]),
        ),
      ),
  );

  for (const row of open) {
    const id = row.btcpayInvoiceId?.trim();
    if (!id || id === except) continue;
    await markBtcpayInvoiceInvalid(id);
    await markBtcpayInvoiceFailed(id, "invalid");
  }
}

export async function markBtcpayInvoiceFailed(
  btcpayInvoiceId: string,
  status: "expired" | "invalid",
): Promise<void> {
  const invoiceId = btcpayInvoiceId.trim();
  if (!invoiceId) return;

  const now = new Date();
  await withServiceDb(async (db) => {
    await db
      .update(billingBtcpayInvoices)
      .set({
        status,
        updatedAt: now,
      })
      .where(
        and(
          eq(billingBtcpayInvoices.btcpayInvoiceId, invoiceId),
          inArray(billingBtcpayInvoices.status, ["pending", "processing"]),
        ),
      );
  });
}

export async function markBtcpayInvoiceProcessing(
  btcpayInvoiceId: string,
): Promise<void> {
  const invoiceId = btcpayInvoiceId.trim();
  if (!invoiceId) return;
  const now = new Date();
  await withServiceDb(async (db) => {
    await db
      .update(billingBtcpayInvoices)
      .set({
        status: "processing",
        updatedAt: now,
      })
      .where(
        and(
          eq(billingBtcpayInvoices.btcpayInvoiceId, invoiceId),
          eq(billingBtcpayInvoices.status, "pending"),
        ),
      );
  });
}
