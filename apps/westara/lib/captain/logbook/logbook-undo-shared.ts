import { isLogbookCashSymbol } from "@/lib/captain/pricing/instrument-identity-shared";
import type { LogbookRow } from "@/lib/captain/reports/logbook-shared";

/** Minimal body to recreate a deleted logbook row via POST /api/logbook/transactions. */
export function logbookRowToCreateBody(
  row: LogbookRow,
): Record<string, unknown> {
  // BTC wallet + multi-fiat cash ledgers: create expects amountEur = portfolio base.
  // Equities: amountEur field is still native trade currency (pass locked FX).
  const isLedgerStyle =
    row.symbol.trim().toUpperCase() === "BTC" ||
    isLogbookCashSymbol(row.symbol);
  const amountEur = isLedgerStyle
    ? Math.abs(row.amountEur)
    : row.amount != null && Number.isFinite(row.amount)
      ? row.amount
      : row.amountEur;
  return {
    accountId: row.accountId,
    symbol: row.symbol,
    name: row.name,
    transactionType: row.transactionType,
    transactionDate: row.transactionDate,
    quantity: row.quantity,
    price: row.price,
    amountEur,
    currency: row.currency,
    fxRate: row.fxRate != null && row.fxRate > 0 ? row.fxRate : 1,
    fee: row.fee,
    tax: row.tax,
    exchange: row.exchange,
    notes: row.notes,
  };
}
