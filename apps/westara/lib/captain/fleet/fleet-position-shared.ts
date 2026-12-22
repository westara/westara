/** Client-safe fleet position sheet payload — no database imports. */

import type { CashBalancePoint } from "@/lib/captain/fleet/fleet-cash-balance-history-shared";
import type { EquityFundamentalsSnapshot } from "@/lib/captain/fundamentals/fundamentals-shared";
import type { IndicatorSeriesPoint } from "@/lib/captain/radar/indicator-series";

/** Most recent logbook dividend for this account + symbol (portfolio base cash). */
export type PositionLastDividend = {
  id: string;
  transactionDate: string;
  /** Net cash received in portfolio base (amountEur). */
  amountEur: number;
};

export type PositionSheetData = {
  priceHistory: { date: string; close: number }[];
  balanceHistory?: CashBalancePoint[];
  indicatorSeries?: IndicatorSeriesPoint[];
  /** Thin equity fundamentals when available (equities/ETFs only). */
  fundamentals?: EquityFundamentalsSnapshot | null;
  /** Overlay-type events for the holding-life chart (may be longer than `transactions`). */
  chartEvents?: {
    id: string;
    transactionDate: string;
    transactionType: string;
    quantity: string;
    price: string | null;
    amountEur?: string | null;
    notes?: string | null;
  }[];
  transactions: {
    id: string;
    transactionDate: string;
    transactionType: string;
    quantity: string;
    price: string | null;
    amountEur: string;
    notes?: string | null;
    externalRef?: string | null;
    accountName: string;
    /** Cost-basis realized P&L (FIFO default) when type is sell/transfer_out and lots exist. */
    realizedPnl?: {
      netEur: number;
      grossEur: number;
      netPct: number | null;
      grossPct: number | null;
      costBasisEur: number;
      holdingDays: number | null;
    } | null;
  }[];
  /** Latest dividend cash event when present — not broker marketing yield. */
  lastDividend?: PositionLastDividend | null;
  logbookNetQuantity?: number | null;
  logbookEventCount?: number;
};

/**
 * Prefer the latest `dividend` row by trade date (then id as stable tie-break).
 * Amount is absolute portfolio-base cash received.
 */
export function pickLastLoggedDividend(
  rows: ReadonlyArray<{
    id: string;
    transactionDate: string;
    transactionType: string;
    amountEur: string | number;
  }>,
): PositionLastDividend | null {
  let best: PositionLastDividend | null = null;

  for (const row of rows) {
    if (row.transactionType !== "dividend") continue;
    const amount =
      typeof row.amountEur === "number" ? row.amountEur : Number(row.amountEur);
    if (!Number.isFinite(amount)) continue;
    const candidate: PositionLastDividend = {
      id: row.id,
      transactionDate: String(row.transactionDate),
      amountEur: Math.abs(amount),
    };
    if (!best) {
      best = candidate;
      continue;
    }
    const dateCmp = candidate.transactionDate.localeCompare(
      best.transactionDate,
    );
    if (
      dateCmp > 0 ||
      (dateCmp === 0 && candidate.id.localeCompare(best.id) > 0)
    ) {
      best = candidate;
    }
  }

  return best;
}
