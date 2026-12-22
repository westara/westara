import type { TransactionType } from "@/lib/captain/core/types";

/**
 * Cash-flow sign for logbook EUR display and aggregates.
 *
 * Household mental model:
 * - Outflow (−): buy, fee, transfer out (money spent / left the wallet)
 * - Inflow (+): sell, dividend, transfer in, opening balance (money / value in)
 * - Neutral (0): stock split (no cash)
 */
export function logbookCashFlowSign(
  transactionType: TransactionType | string,
): -1 | 0 | 1 {
  switch (transactionType) {
    case "buy":
    case "transfer_out":
    case "fee":
      return -1;
    case "sell":
    case "dividend":
    case "transfer_in":
    case "opening_balance":
      return 1;
    case "stock_split":
      return 0;
    default:
      return 1;
  }
}

/**
 * Normalize transaction EUR totals to **cash-flow** sign.
 * Idempotent on re-apply (uses abs then type sign).
 *
 * Matches the trade sheet Netto-Cash preview and household intuition:
 * spends negative, receipts positive.
 */
export function normalizeTransactionAmountEur(
  transactionType: TransactionType | string,
  amountEur: number,
): number {
  if (!Number.isFinite(amountEur)) return amountEur;
  const magnitude = Math.abs(amountEur);
  const sign = logbookCashFlowSign(transactionType);
  if (sign === 0) return 0;
  return sign * magnitude;
}
