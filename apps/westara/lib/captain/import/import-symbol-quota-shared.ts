/**
 * Symbols a workbook import can turn into open holdings.
 * Sells, dividends, and fees do not open a position by themselves.
 */

import { mapTransactionType } from "@/lib/captain/import/import-parser-shared";
import { POSITION_QTY_EPSILON } from "@/lib/captain/ledger/constants";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/cash-symbol-shared";

const OPENING_TRANSACTION_TYPES = new Set([
  "buy",
  "transfer_in",
  "opening_balance",
]);

const CLOSING_TRANSACTION_TYPES = new Set(["sell", "transfer_out"]);

export type ActivityQuotaRow = {
  symbol: string;
  transactionType: string;
  quantity: number;
  /**
   * When set, quantity nets inside that account. Two accounts must not
   * cancel the same ticker (a buy on one book and a sell on another).
   */
  accountKey?: string | null;
};

export function importSymbolsThatCanOpenHoldings(input: {
  holdings: readonly { symbol: string }[];
  transactions: readonly { symbol: string; transactionType: string }[];
  importHoldings: boolean;
  importTransactions: boolean;
}): string[] {
  const symbols: string[] = [];
  if (input.importHoldings) {
    for (const holding of input.holdings) symbols.push(holding.symbol);
  }
  if (input.importTransactions) {
    for (const tx of input.transactions) {
      if (OPENING_TRANSACTION_TYPES.has(tx.transactionType)) {
        symbols.push(tx.symbol);
      }
    }
  }
  return symbols;
}

/**
 * Investment symbols an activity batch can leave open.
 * Nets opening legs against closing legs. A fully closed history
 * (buy then sell of the same ticker) does not take a slot.
 * Cash currencies (EUR, USD, CHF, GBP, CASH) are not investments.
 * Securities count only while net quantity stays long.
 */
export function activitySymbolsThatCanOpenHoldings(
  rows: readonly ActivityQuotaRow[],
): string[] {
  const net = new Map<string, { symbol: string; quantity: number }>();
  for (const row of rows) {
    const symbol = row.symbol.trim().toUpperCase();
    if (!symbol || isLogbookCashSymbol(symbol)) continue;
    const qty = Math.abs(Number(row.quantity));
    if (!Number.isFinite(qty) || qty <= POSITION_QTY_EPSILON) continue;
    let delta = 0;
    if (OPENING_TRANSACTION_TYPES.has(row.transactionType)) delta = qty;
    else if (CLOSING_TRANSACTION_TYPES.has(row.transactionType)) delta = -qty;
    else continue;
    const accountKey = row.accountKey?.trim() ?? "";
    const key = `${accountKey}\0${symbol}`;
    const current = net.get(key);
    if (current) current.quantity += delta;
    else net.set(key, { symbol, quantity: delta });
  }
  const open = new Set<string>();
  for (const entry of net.values()) {
    if (entry.quantity > POSITION_QTY_EPSILON) open.add(entry.symbol);
  }
  return [...open];
}

/** Broker workbook rows (eToro, IBKR, WealthAPI) → symbols that can open holdings. */
export function brokerRowsThatCanOpenHoldings(
  rows: readonly {
    Symbol?: string | null;
    Type?: string | null;
    Qty?: number | string | null;
    Account?: string | null;
  }[],
): string[] {
  const activity: ActivityQuotaRow[] = [];
  for (const row of rows) {
    const transactionType = mapTransactionType(
      row.Type != null ? String(row.Type) : undefined,
    );
    if (!transactionType) continue;
    const quantity = Number(row.Qty ?? 0);
    activity.push({
      symbol: String(row.Symbol ?? ""),
      transactionType,
      quantity,
      accountKey: row.Account != null ? String(row.Account) : null,
    });
  }
  return activitySymbolsThatCanOpenHoldings(activity);
}
