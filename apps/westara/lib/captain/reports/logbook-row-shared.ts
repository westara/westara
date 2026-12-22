/**
 * Logbook row model, type labels, list filters, and isolated qty deltas.
 */

import { isBankAisDepotHoldingSnapshotNote } from "@/lib/captain/bank-ais/bank-ais-depot-shared";
import { isBtcWatchReconcileRow } from "@/lib/captain/btc-watch/btc-watch-map-txs-shared";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/instrument-identity-shared";
import {
  normalizeLogbookSearchQuery,
  resolveLogbookListAccountIds,
  resolveLogbookListTransactionTypes,
  resolveLogbookListYears,
} from "@/lib/captain/reports/logbook-list-params-shared";

export const LOGBOOK_TRANSACTION_TYPE_ORDER = [
  "opening_balance",
  "buy",
  "sell",
  "dividend",
  "stock_split",
  "transfer_in",
  "transfer_out",
  "fee",
] as const;

export function logbookRowIsDepotSnapshot(
  notes: string | null | undefined,
): boolean {
  return isBankAisDepotHoldingSnapshotNote(notes);
}

export function logbookRowIsBtcWatchReconcile(row: {
  externalRef?: string | null;
  notes?: string | null;
}): boolean {
  return isBtcWatchReconcileRow(row);
}

export type LogbookRowBadgeKind = "snapshot" | "adjustment" | "type";

export function logbookRowBadgeKind(row: {
  transactionType: string;
  notes?: string | null;
  externalRef?: string | null;
}): LogbookRowBadgeKind {
  if (logbookRowIsDepotSnapshot(row.notes)) return "snapshot";
  if (logbookRowIsBtcWatchReconcile(row)) return "adjustment";
  return "type";
}

export function logbookRowBadgeType(
  kind: LogbookRowBadgeKind,
  transactionType: string,
): string {
  if (kind === "snapshot") return "snapshot";
  if (kind === "adjustment") return "adjustment";
  return transactionType;
}

export function logbookRowDisplayName(
  row: {
    name?: string | null;
    externalRef?: string | null;
    notes?: string | null;
  },
  adjustmentName: string,
): string {
  const name = row.name?.trim();
  if (name) return name;
  if (logbookRowIsBtcWatchReconcile(row)) return adjustmentName;
  return "—";
}

/** Snapshot Kaufs and watch-only plugs have no bank Spesen/Steuern. */
export function logbookRowFeeTaxValue(
  value: number | null | undefined,
  notes: string | null | undefined,
  externalRef?: string | null,
): number | null {
  if (logbookRowIsDepotSnapshot(notes)) return null;
  if (logbookRowIsBtcWatchReconcile({ notes, externalRef })) return null;
  return value ?? null;
}

export const LOGBOOK_TRANSACTION_TYPE_LABELS: Record<string, string> = {
  opening_balance: "Opening balance",
  buy: "Buy",
  sell: "Sell",
  dividend: "Dividend",
  stock_split: "Stock split",
  transfer_in: "Transfer in",
  transfer_out: "Transfer out",
  fee: "Fee",
};

export function logbookTransactionTypeLabel(transactionType: string): string {
  return (
    LOGBOOK_TRANSACTION_TYPE_LABELS[transactionType] ??
    transactionType.replace(/_/g, " ")
  );
}

export type LogbookTotals = {
  count: number;
  buyCount: number;
  sellCount: number;
  dividendCount: number;
  netFlowEur: number;
};

export function computeLogbookTotals(rows: LogbookRow[]): LogbookTotals {
  return rows.reduce<LogbookTotals>(
    (acc, row) => {
      acc.count += 1;
      acc.netFlowEur += row.amountEur;
      if (row.transactionType === "buy") acc.buyCount += 1;
      if (row.transactionType === "sell") acc.sellCount += 1;
      if (row.transactionType === "dividend") acc.dividendCount += 1;
      return acc;
    },
    {
      count: 0,
      buyCount: 0,
      sellCount: 0,
      dividendCount: 0,
      netFlowEur: 0,
    },
  );
}

/** Cost-basis realized P&L (FIFO default) for a sell / transfer_out logbook row. */
export type LogbookRealizedPnl = {
  netEur: number;
  grossEur: number;
  netPct: number | null;
  grossPct: number | null;
  costBasisEur: number;
  holdingDays: number | null;
};

export type LogbookRow = {
  id: string;
  transactionDate: string;
  transactionType: string;
  /** Ticker symbol (e.g. MSTR, BTC). */
  symbol: string;
  /** Security / company name from the transaction or linked holding. */
  name: string | null;
  quantity: number;
  price: number | null;
  /**
   * Native cash amount in trade currency (`currency`) — non-negative magnitude.
   * Always set by list/API map; optional on optimistic client-only rows.
   */
  amount?: number;
  /**
   * Portfolio-base amount at trade date (column name is historical).
   * Cash-flow signed (buy/outflow −, sell/inflow +). Magnitude is
   * amount × fxRate for non-base trades when rate was locked at save.
   */
  amountEur: number;
  /**
   * FX locked at trade date: native → portfolio base.
   * Never recomputed from live markets for historical rows.
   */
  fxRate?: number;
  fee: number | null;
  tax: number | null;
  currency: string;
  accountId: string;
  accountName: string;
  accountColor: string | null;
  /** Account type for Konto glyphs (cash / depot / BTC). */
  accountType?: string | null;
  exchange: string | null;
  notes: string | null;
  /**
   * Broker order / position id when imported (e.g. Volksbank Auftrags-Nr.).
   * Read-only provenance in the edit sheet.
   */
  externalRef?: string | null;
  /** True when the row was written by an import (import_hash set). */
  hasImportHash?: boolean;
  /**
   * Cost-basis realized P&L (FIFO default) for sell / transfer_out when lots exist.
   * Null for non-exits or when cost basis cannot be determined.
   */
  realizedPnl?: LogbookRealizedPnl | null;
};

/**
 * Signed quantity delta for a single logbook event in isolation.
 * Prefer chronological engines for real books: open projection, realized, and
 * closed all treat `opening_balance` as a **lot replace**, not a stack — do not
 * use this helper alone for opening_balance replay.
 */
export function transactionQuantityDelta(
  transactionType: string,
  quantity: number,
): number {
  if (transactionType === "opening_balance") {
    return Number.isFinite(quantity) ? quantity : 0;
  }
  const qty = Math.abs(quantity);
  if (!Number.isFinite(qty) || qty === 0) return 0;
  switch (transactionType) {
    case "buy":
    case "transfer_in":
      return qty;
    case "sell":
    case "transfer_out":
      return -qty;
    case "stock_split":
      return 0;
    default:
      return 0;
  }
}

export function logbookCountsTowardPositionQuantity(
  transactionType: string,
): boolean {
  return transactionQuantityDelta(transactionType, 1) !== 0;
}

/**
 * Giro / pocket closing snapshots live in the logbook so Fleet can show cash.
 * They are not stock trades — hide them on the unscoped Activity table.
 * Account-scoped views and an explicit opening-balance filter still show them.
 */
export function logbookHidesUnscopedCashOpening(input: {
  hasAccountScope: boolean;
  transactionTypes?: readonly string[] | null;
}): boolean {
  if (input.hasAccountScope) return false;
  return !input.transactionTypes?.includes("opening_balance");
}

export function logbookRowIsUnscopedCashOpening(row: {
  transactionType: string;
  symbol: string;
}): boolean {
  return (
    row.transactionType === "opening_balance" && isLogbookCashSymbol(row.symbol)
  );
}

/** Manual cash / pocket accounts. Depot settlement cash is not this type. */
export const LOGBOOK_CASH_ACCOUNT_TYPE = "bank_cash";

/**
 * ATM deposit `external_ref` prefix. Same literal as the cash-withdrawal writer.
 */
export const LOGBOOK_CASH_ACCOUNT_REF_PREFIX = "atm:";

export function logbookCashAccountRefLikePattern(): string {
  return `${LOGBOOK_CASH_ACCOUNT_REF_PREFIX}%`;
}

export function logbookExternalRefIsCashAccountActivity(
  externalRef: string | null | undefined,
): boolean {
  const ref = externalRef?.trim().toLowerCase() ?? "";
  return ref.startsWith(LOGBOOK_CASH_ACCOUNT_REF_PREFIX);
}

/** Bargeld rows and ATM deposits. EUR cash on a real depot is neither. */
export function logbookRowIsCashAccountActivity(row: {
  accountType?: string | null;
  externalRef?: string | null;
}): boolean {
  return (
    row.accountType === LOGBOOK_CASH_ACCOUNT_TYPE ||
    logbookExternalRefIsCashAccountActivity(row.externalRef)
  );
}

/** How the unscoped tape treats wallet rows. Account scope turns the hide off. */
export type LogbookUnscopedCashAccountHide = "off" | "all" | "except-opening";

/**
 * Wallet activity is not a depot trade. Hide it on the unscoped Depotumsätze
 * tape (list and strip totals). Filtering to Bargeld, or any account, shows
 * that account. An explicit opening-balance filter still shows cash openings.
 */
export function logbookUnscopedCashAccountHide(input: {
  hasAccountScope: boolean;
  transactionTypes?: readonly string[] | null;
}): LogbookUnscopedCashAccountHide {
  if (input.hasAccountScope) return "off";
  if (input.transactionTypes?.includes("opening_balance")) {
    return "except-opening";
  }
  return "all";
}

export function logbookRowHiddenAsUnscopedCashAccount(input: {
  hasAccountScope: boolean;
  transactionTypes?: readonly string[] | null;
  row: {
    transactionType: string;
    accountType?: string | null;
    externalRef?: string | null;
  };
}): boolean {
  const hide = logbookUnscopedCashAccountHide(input);
  if (hide === "off") return false;
  if (!logbookRowIsCashAccountActivity(input.row)) return false;
  if (
    hide === "except-opening" &&
    input.row.transactionType === "opening_balance"
  ) {
    return false;
  }
  return true;
}

export type LogbookListFilters = {
  query?: string;
  /** @deprecated Prefer accountIds */
  accountId?: string;
  accountIds?: string[];
  /** @deprecated Prefer transactionTypes */
  transactionType?: string;
  transactionTypes?: string[];
  /** @deprecated Prefer years */
  year?: number;
  years?: number[];
};

export function logbookRowMatchesFilters(
  row: LogbookRow,
  filters: LogbookListFilters,
): boolean {
  const accountIds = resolveLogbookListAccountIds(filters);
  if (accountIds?.length && !accountIds.includes(row.accountId)) {
    return false;
  }
  const transactionTypes = resolveLogbookListTransactionTypes(filters);
  if (
    transactionTypes?.length &&
    !transactionTypes.includes(row.transactionType)
  ) {
    return false;
  }
  const hasAccountScope = Boolean(accountIds?.length);
  if (
    logbookHidesUnscopedCashOpening({
      hasAccountScope,
      transactionTypes,
    }) &&
    logbookRowIsUnscopedCashOpening(row)
  ) {
    return false;
  }
  if (
    logbookRowHiddenAsUnscopedCashAccount({
      hasAccountScope,
      transactionTypes,
      row,
    })
  ) {
    return false;
  }
  const years = resolveLogbookListYears(filters);
  if (years?.length) {
    const year = Number.parseInt(row.transactionDate.slice(0, 4), 10);
    if (!years.includes(year)) return false;
  }
  const query = normalizeLogbookSearchQuery(filters.query);
  if (query) {
    const haystack = [
      row.symbol,
      row.name ?? "",
      row.accountName,
      row.exchange ?? "",
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(query.toLowerCase())) return false;
  }
  return true;
}

export const LOGBOOK_RECONCILE_QTY_EPSILON = 1e-6;
