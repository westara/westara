/**
 * Optimistic logbook list / totals patches after create, update, or delete.
 */

import {
  applyReplayNetQuantitiesToFilterTotals,
  EMPTY_LOGBOOK_FILTER_TOTALS,
  type LogbookFilterTotals,
  type LogbookSymbolTotals,
  type LogbookTypeTotals,
  mergeLogbookQuantityByCurrency,
  mergeLogbookQuantityCurrencies,
  mergeLogbookQuantityUnit,
  sortLogbookTypeTotals,
} from "@/lib/captain/reports/logbook-quantity-shared";
import {
  type LogbookListFilters,
  type LogbookRow,
  type LogbookTotals,
  logbookCountsTowardPositionQuantity,
  logbookRowMatchesFilters,
  transactionQuantityDelta,
} from "@/lib/captain/reports/logbook-row-shared";

export type LogbookListResult = {
  rows: LogbookRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  pageCount: number;
  filterTotals: LogbookFilterTotals;
};

export type LogbookListPatch =
  | {
      op: "upsert";
      row: LogbookRow;
      /** Replay-aware ticker nets when stock splits are in the filtered set. */
      replayNetBySymbol?: Record<string, number>;
    }
  | {
      op: "remove";
      rowId: string;
      row?: LogbookRow;
      replayNetBySymbol?: Record<string, number>;
    };

function adjustLogbookTypeBucket(
  byType: LogbookTypeTotals[],
  row: LogbookRow,
  sign: 1 | -1,
): LogbookTypeTotals[] {
  const qtyDelta =
    sign * transactionQuantityDelta(row.transactionType, row.quantity);
  const feeDelta = sign * (row.fee ?? 0);
  const taxDelta = sign * (row.tax ?? 0);
  const eurDelta = sign * row.amountEur;
  const countsTowardQty = logbookCountsTowardPositionQuantity(
    row.transactionType,
  );
  const typeIndex = byType.findIndex(
    (entry) => entry.transactionType === row.transactionType,
  );
  let nextByType = [...byType];

  if (typeIndex >= 0) {
    const existing = nextByType[typeIndex];
    const nextCount = existing.count + sign;
    if (nextCount <= 0) {
      nextByType = nextByType.filter((_, index) => index !== typeIndex);
    } else {
      nextByType[typeIndex] = {
        ...existing,
        count: nextCount,
        totalQuantity: existing.totalQuantity + qtyDelta,
        totalFee: existing.totalFee + feeDelta,
        totalTax: existing.totalTax + taxDelta,
        totalAmountEur: existing.totalAmountEur + eurDelta,
        quantityCurrencies: mergeLogbookQuantityCurrencies(
          existing.quantityCurrencies,
          row.currency,
          sign,
          countsTowardQty,
        ),
        quantityUnit: mergeLogbookQuantityUnit(
          existing.quantityUnit,
          row.symbol,
          countsTowardQty,
          sign,
        ),
        quantityByCurrency: mergeLogbookQuantityByCurrency(
          existing.quantityByCurrency,
          row,
          sign,
        ),
      };
    }
  } else if (sign > 0) {
    nextByType = sortLogbookTypeTotals([
      ...nextByType,
      {
        transactionType: row.transactionType,
        count: 1,
        totalQuantity: transactionQuantityDelta(
          row.transactionType,
          row.quantity,
        ),
        totalFee: row.fee ?? 0,
        totalTax: row.tax ?? 0,
        totalAmountEur: row.amountEur,
        quantityCurrencies: mergeLogbookQuantityCurrencies(
          [],
          row.currency,
          1,
          countsTowardQty,
        ),
        quantityUnit: mergeLogbookQuantityUnit(
          "none",
          row.symbol,
          countsTowardQty,
          1,
        ),
        quantityByCurrency: mergeLogbookQuantityByCurrency([], row, 1),
      },
    ]);
  }

  return nextByType;
}

function adjustLogbookSymbolBucket(
  bySymbol: LogbookSymbolTotals[],
  row: LogbookRow,
  sign: 1 | -1,
): LogbookSymbolTotals[] {
  const qtyDelta =
    sign * transactionQuantityDelta(row.transactionType, row.quantity);
  const feeDelta = sign * (row.fee ?? 0);
  const taxDelta = sign * (row.tax ?? 0);
  const eurDelta = sign * row.amountEur;
  const symbolIndex = bySymbol.findIndex(
    (entry) => entry.symbol === row.symbol,
  );
  let nextBySymbol = [...bySymbol];

  if (symbolIndex >= 0) {
    const existing = nextBySymbol[symbolIndex];
    const nextCount = existing.count + sign;
    if (nextCount <= 0) {
      nextBySymbol = nextBySymbol.filter((_, index) => index !== symbolIndex);
    } else {
      nextBySymbol[symbolIndex] = {
        ...existing,
        name: existing.name ?? row.name,
        count: nextCount,
        totalQuantity: existing.totalQuantity + qtyDelta,
        totalFee: existing.totalFee + feeDelta,
        totalTax: existing.totalTax + taxDelta,
        totalAmountEur: existing.totalAmountEur + eurDelta,
        byType: adjustLogbookTypeBucket(existing.byType, row, sign),
      };
    }
  } else if (sign > 0) {
    nextBySymbol = [
      ...nextBySymbol,
      {
        symbol: row.symbol,
        name: row.name,
        count: 1,
        totalQuantity: transactionQuantityDelta(
          row.transactionType,
          row.quantity,
        ),
        totalFee: row.fee ?? 0,
        totalTax: row.tax ?? 0,
        totalAmountEur: row.amountEur,
        byType: adjustLogbookTypeBucket([], row, 1),
      },
    ].sort((a, b) => a.symbol.localeCompare(b.symbol));
  }

  return nextBySymbol;
}

function adjustLogbookFilterTotals(
  totals: LogbookFilterTotals,
  row: LogbookRow,
  sign: 1 | -1,
): LogbookFilterTotals {
  const qtyDelta =
    sign * transactionQuantityDelta(row.transactionType, row.quantity);
  const feeDelta = sign * (row.fee ?? 0);
  const taxDelta = sign * (row.tax ?? 0);
  const eurDelta = sign * row.amountEur;
  const countsTowardQty = logbookCountsTowardPositionQuantity(
    row.transactionType,
  );

  return {
    totalQuantity: totals.totalQuantity + qtyDelta,
    totalFee: totals.totalFee + feeDelta,
    totalTax: totals.totalTax + taxDelta,
    totalAmountEur: totals.totalAmountEur + eurDelta,
    byType: adjustLogbookTypeBucket(totals.byType, row, sign),
    bySymbol: adjustLogbookSymbolBucket(totals.bySymbol, row, sign),
    quantityCurrencies: mergeLogbookQuantityCurrencies(
      totals.quantityCurrencies,
      row.currency,
      sign,
      countsTowardQty,
    ),
    quantityUnit: mergeLogbookQuantityUnit(
      totals.quantityUnit,
      row.symbol,
      countsTowardQty,
      sign,
    ),
    quantityByCurrency: mergeLogbookQuantityByCurrency(
      totals.quantityByCurrency,
      row,
      sign,
    ),
  };
}

function patchLogbookFilterTotals(
  totals: LogbookFilterTotals,
  patch: LogbookListPatch,
  rows: LogbookRow[],
  filters: LogbookListFilters,
): LogbookFilterTotals {
  if (patch.op === "remove") {
    const row = patch.row ?? rows.find((entry) => entry.id === patch.rowId);
    if (!row || !logbookRowMatchesFilters(row, filters)) return totals;
    return adjustLogbookFilterTotals(totals, row, -1);
  }

  const previous = rows.find((entry) => entry.id === patch.row.id);
  let next = totals;
  if (previous && logbookRowMatchesFilters(previous, filters)) {
    next = adjustLogbookFilterTotals(next, previous, -1);
  }
  if (logbookRowMatchesFilters(patch.row, filters)) {
    next = adjustLogbookFilterTotals(next, patch.row, 1);
  }
  return next;
}

function adjustLogbookTotals(
  totals: LogbookTotals,
  row: LogbookRow,
  sign: 1 | -1,
): LogbookTotals {
  return {
    count: Math.max(0, totals.count + sign),
    buyCount:
      row.transactionType === "buy"
        ? Math.max(0, totals.buyCount + sign)
        : totals.buyCount,
    sellCount:
      row.transactionType === "sell"
        ? Math.max(0, totals.sellCount + sign)
        : totals.sellCount,
    dividendCount:
      row.transactionType === "dividend"
        ? Math.max(0, totals.dividendCount + sign)
        : totals.dividendCount,
    netFlowEur: totals.netFlowEur + sign * row.amountEur,
  };
}

export function applyLogbookTotalsPatch(
  totals: LogbookTotals,
  patch: LogbookListPatch,
  rows: LogbookRow[],
): LogbookTotals {
  if (patch.op === "remove") {
    const row = patch.row ?? rows.find((entry) => entry.id === patch.rowId);
    if (!row) return totals;
    return adjustLogbookTotals(totals, row, -1);
  }

  const previous = rows.find((entry) => entry.id === patch.row.id);
  let next = totals;
  if (previous) next = adjustLogbookTotals(next, previous, -1);
  return adjustLogbookTotals(next, patch.row, 1);
}

export function applyAccountTransactionCountsPatch(
  counts: Record<string, number>,
  patch: LogbookListPatch,
  rows: LogbookRow[],
): Record<string, number> {
  const next = { ...counts };

  if (patch.op === "remove") {
    const row = patch.row ?? rows.find((entry) => entry.id === patch.rowId);
    if (!row) return next;
    next[row.accountId] = Math.max(0, (next[row.accountId] ?? 0) - 1);
    return next;
  }

  const previous = rows.find((entry) => entry.id === patch.row.id);
  if (previous) {
    if (previous.accountId === patch.row.accountId) return next;
    next[previous.accountId] = Math.max(0, (next[previous.accountId] ?? 0) - 1);
    next[patch.row.accountId] = (next[patch.row.accountId] ?? 0) + 1;
    return next;
  }

  next[patch.row.accountId] = (next[patch.row.accountId] ?? 0) + 1;
  return next;
}

export function applyLogbookListPatch(
  list: LogbookListResult,
  patch: LogbookListPatch,
  filters: LogbookListFilters,
): LogbookListResult {
  let filterTotals = patchLogbookFilterTotals(
    list.filterTotals ?? EMPTY_LOGBOOK_FILTER_TOTALS,
    patch,
    list.rows,
    filters,
  );

  if (patch.replayNetBySymbol && Object.keys(patch.replayNetBySymbol).length) {
    filterTotals = applyReplayNetQuantitiesToFilterTotals(
      filterTotals,
      new Map(Object.entries(patch.replayNetBySymbol)),
    );
  }

  if (patch.op === "remove") {
    const hadRow = list.rows.some((row) => row.id === patch.rowId);
    if (!hadRow) return list;
    return {
      ...list,
      rows: list.rows.filter((row) => row.id !== patch.rowId),
      totalCount: Math.max(0, list.totalCount - 1),
      filterTotals,
    };
  }

  const matches = logbookRowMatchesFilters(patch.row, filters);
  const existingIndex = list.rows.findIndex((row) => row.id === patch.row.id);

  if (existingIndex >= 0) {
    if (!matches) {
      return {
        ...list,
        rows: list.rows.filter((row) => row.id !== patch.row.id),
        totalCount: Math.max(0, list.totalCount - 1),
        filterTotals,
      };
    }
    const rows = [...list.rows];
    rows[existingIndex] = patch.row;
    return { ...list, rows, filterTotals };
  }

  if (!matches) {
    // The row stays off this tape. Keep a split replay overlay if one was
    // attached, and do not count the row in the strip.
    return filterTotals === list.filterTotals
      ? list
      : { ...list, filterTotals };
  }

  const rows = [patch.row, ...list.rows];
  if (rows.length > list.pageSize) rows.pop();
  return {
    ...list,
    rows,
    totalCount: list.totalCount + 1,
    filterTotals,
  };
}
