import "server-only";

import { and, desc, eq, isNotNull } from "drizzle-orm";

import { BTCPAY_DEFAULT_GRACE_DAYS } from "@/lib/billing/btcpay-shared";
import { getBtcpayGraceDays } from "@/lib/billing/config";
import {
  type BtcpayFounderRun,
  btcpayRenewalAmountCents,
  resolveBtcpayFounderRun,
} from "@/lib/billing/founder-price-shared";
import { withServiceDb } from "@/lib/db";
import { billingBtcpayInvoices } from "@/lib/db/billing-schema";

/** Settled invoices only; enough history for years of monthly renewals. */
const SETTLED_INVOICE_SCAN_LIMIT = 500;

function graceDays(): number {
  const n = getBtcpayGraceDays();
  if (!Number.isFinite(n) || n < 0 || n > 30) return BTCPAY_DEFAULT_GRACE_DAYS;
  return n;
}

/** Founder run of the household's current BTCPay subscription on `planId`. */
export async function loadBtcpayFounderRun(input: {
  householdId: string;
  planId: string;
  now?: Date;
}): Promise<BtcpayFounderRun> {
  const rows = await withServiceDb(async (db) =>
    db
      .select({
        planId: billingBtcpayInvoices.planId,
        kind: billingBtcpayInvoices.kind,
        amountCents: billingBtcpayInvoices.amountCents,
        settledAt: billingBtcpayInvoices.settledAt,
        periodEnd: billingBtcpayInvoices.periodEnd,
      })
      .from(billingBtcpayInvoices)
      .where(
        and(
          eq(billingBtcpayInvoices.householdId, input.householdId),
          eq(billingBtcpayInvoices.status, "settled"),
          isNotNull(billingBtcpayInvoices.settledAt),
        ),
      )
      .orderBy(desc(billingBtcpayInvoices.settledAt))
      .limit(SETTLED_INVOICE_SCAN_LIMIT),
  );
  return resolveBtcpayFounderRun({
    invoices: rows.flatMap((row) =>
      row.settledAt ? [{ ...row, settledAt: row.settledAt }] : [],
    ),
    planId: input.planId,
    now: input.now ?? new Date(),
    graceDays: graceDays(),
  });
}

/** Renewal amount in cents: the founder's booked amount, else the list. */
export async function btcpayRenewalAmountCentsForHousehold(input: {
  householdId: string;
  planId: string;
  listAmountCents: number;
}): Promise<number> {
  const run = await loadBtcpayFounderRun(input);
  return btcpayRenewalAmountCents({
    listAmountCents: input.listAmountCents,
    run,
  });
}
