/**
 * Logbook quantity units / multi-currency totals helpers.
 */

import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/instrument-identity-shared";
import {
  LOGBOOK_TRANSACTION_TYPE_ORDER,
  type LogbookRow,
  logbookCountsTowardPositionQuantity,
  transactionQuantityDelta,
} from "@/lib/captain/reports/logbook-row-shared";

/** What the quantity column means for qty-relevant rows in a filter. */
export type LogbookQuantityUnit =
  | "none"
  | "cash"
  | "shares"
  | "bitcoin"
  | "mixed";

function logbookQuantityUnitForSymbol(
  symbol: string,
): "cash" | "shares" | "bitcoin" {
  if (isLogbookCashSymbol(symbol)) return "cash";
  if (isBtcSymbol(symbol)) return "bitcoin";
  return "shares";
}

export type LogbookQuantityByCurrency = {
  currency: string;
  quantity: number;
};

export type LogbookTypeTotals = {
  transactionType: string;
  count: number;
  totalQuantity: number;
  totalFee: number;
  totalTax: number;
  totalAmountEur: number;
  /**
   * Distinct ISO currencies among qty-relevant rows of this type.
   * Used with quantityUnit / quantityByCurrency for cash display.
   */
  quantityCurrencies: string[];
  /** cash | shares | mixed | none for this type only */
  quantityUnit: LogbookQuantityUnit;
  /** Signed qty per currency for this type (cash multi-fiat). */
  quantityByCurrency: LogbookQuantityByCurrency[];
};

export type LogbookSymbolTotals = {
  symbol: string;
  name: string | null;
  count: number;
  totalQuantity: number;
  totalFee: number;
  totalTax: number;
  totalAmountEur: number;
  byType: LogbookTypeTotals[];
};

export type LogbookFilterTotals = {
  totalQuantity: number;
  totalFee: number;
  totalTax: number;
  totalAmountEur: number;
  byType: LogbookTypeTotals[];
  bySymbol: LogbookSymbolTotals[];
  /**
   * Distinct ISO currencies among qty-relevant rows in the filter.
   * Used with quantityUnit for cash multi-fiat display.
   */
  quantityCurrencies: string[];
  /** cash | shares | mixed (cash+equities) | none */
  quantityUnit: LogbookQuantityUnit;
  /** Signed qty deltas per currency (cash footers). */
  quantityByCurrency: LogbookQuantityByCurrency[];
};

export const EMPTY_LOGBOOK_FILTER_TOTALS: LogbookFilterTotals = {
  totalQuantity: 0,
  totalFee: 0,
  totalTax: 0,
  totalAmountEur: 0,
  byType: [],
  bySymbol: [],
  quantityCurrencies: [],
  quantityUnit: "none",
  quantityByCurrency: [],
};

/** ISO code for quantity-currency mix checks (rejects generic CASH). */
export function normalizeLogbookQuantityCurrency(
  value: string | null | undefined,
): string | null {
  const code = value?.trim().toUpperCase() ?? "";
  if (/^[A-Z]{3}$/.test(code) && code !== "CASH") return code;
  return null;
}

/**
 * @deprecated Prefer quantityUnit — multi-currency equities can still sum shares.
 * True when cash qty may be shown as one number (0–1 currency).
 */
export function canCombineLogbookQuantityTotals(
  quantityCurrencies: string[] | null | undefined,
): boolean {
  return (quantityCurrencies?.length ?? 0) <= 1;
}

/** Distinct currencies for rows that affect position quantity. */
export function collectLogbookQuantityCurrencies(
  rows: ReadonlyArray<{ transactionType: string; currency: string }>,
): string[] {
  const codes = new Set<string>();
  for (const row of rows) {
    if (!logbookCountsTowardPositionQuantity(row.transactionType)) continue;
    const code = normalizeLogbookQuantityCurrency(row.currency);
    if (code) codes.add(code);
  }
  return [...codes].sort();
}

/** Per transaction-type currency sets for type subtotal qty display. */
export function collectLogbookQuantityCurrenciesByType(
  rows: ReadonlyArray<{ transactionType: string; currency: string }>,
): Map<string, string[]> {
  const map = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!logbookCountsTowardPositionQuantity(row.transactionType)) continue;
    const code = normalizeLogbookQuantityCurrency(row.currency);
    if (!code) continue;
    let set = map.get(row.transactionType);
    if (!set) {
      set = new Set();
      map.set(row.transactionType, set);
    }
    set.add(code);
  }
  return new Map(
    [...map.entries()].map(([type, set]) => [type, [...set].sort()]),
  );
}

/**
 * Whether qty-relevant rows are cash, equity shares, bitcoin, a mix, or none.
 * Mixed books must not share one footer quantity (shares + BTC is not 4.667).
 */
export function classifyLogbookQuantityUnit(
  rows: ReadonlyArray<{ transactionType: string; symbol: string }>,
): LogbookQuantityUnit {
  const seen = new Set<"cash" | "shares" | "bitcoin">();
  for (const row of rows) {
    if (!logbookCountsTowardPositionQuantity(row.transactionType)) continue;
    seen.add(logbookQuantityUnitForSymbol(row.symbol));
  }
  if (seen.size === 0) return "none";
  if (seen.size > 1) return "mixed";
  return [...seen][0] ?? "none";
}

/** Signed qty deltas rolled up by ISO currency (for cash multi-fiat footers). */
export function collectLogbookQuantityByCurrency(
  rows: ReadonlyArray<{
    transactionType: string;
    currency: string;
    quantity: number;
  }>,
): LogbookQuantityByCurrency[] {
  const map = new Map<string, number>();
  for (const row of rows) {
    if (!logbookCountsTowardPositionQuantity(row.transactionType)) continue;
    const code = normalizeLogbookQuantityCurrency(row.currency);
    if (!code) continue;
    const delta = transactionQuantityDelta(row.transactionType, row.quantity);
    map.set(code, (map.get(code) ?? 0) + delta);
  }
  return [...map.entries()]
    .map(([currency, quantity]) => ({ currency, quantity }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

/** Per-type signed qty by currency + unit classification. */
export function collectLogbookQuantityMetaByType(
  rows: ReadonlyArray<{
    transactionType: string;
    symbol: string;
    currency: string;
    quantity: number;
  }>,
): Map<
  string,
  {
    quantityCurrencies: string[];
    quantityUnit: LogbookQuantityUnit;
    quantityByCurrency: LogbookQuantityByCurrency[];
  }
> {
  const byTypeRows = new Map<
    string,
    Array<{
      transactionType: string;
      symbol: string;
      currency: string;
      quantity: number;
    }>
  >();
  for (const row of rows) {
    if (!logbookCountsTowardPositionQuantity(row.transactionType)) continue;
    const list = byTypeRows.get(row.transactionType) ?? [];
    list.push(row);
    byTypeRows.set(row.transactionType, list);
  }

  const result = new Map<
    string,
    {
      quantityCurrencies: string[];
      quantityUnit: LogbookQuantityUnit;
      quantityByCurrency: LogbookQuantityByCurrency[];
    }
  >();
  for (const [type, typeRows] of byTypeRows) {
    result.set(type, {
      quantityCurrencies: collectLogbookQuantityCurrencies(typeRows),
      quantityUnit: classifyLogbookQuantityUnit(typeRows),
      quantityByCurrency: collectLogbookQuantityByCurrency(typeRows),
    });
  }
  return result;
}

/**
 * Optimistic totals patch: on add, union currency; on remove, keep set
 * (conservative — may keep suppressing qty after last multi-currency row).
 */
export function mergeLogbookQuantityCurrencies(
  currencies: string[],
  currency: string | null | undefined,
  sign: 1 | -1,
  countsTowardQty: boolean,
): string[] {
  if (!countsTowardQty) return currencies;
  const code = normalizeLogbookQuantityCurrency(currency);
  if (!code) return currencies;
  if (sign < 0) return currencies;
  if (currencies.includes(code)) return currencies;
  return [...currencies, code].sort();
}

export function mergeLogbookQuantityByCurrency(
  entries: LogbookQuantityByCurrency[],
  row: Pick<LogbookRow, "transactionType" | "currency" | "quantity">,
  sign: 1 | -1,
): LogbookQuantityByCurrency[] {
  if (!logbookCountsTowardPositionQuantity(row.transactionType)) return entries;
  const code = normalizeLogbookQuantityCurrency(row.currency);
  if (!code) return entries;
  const delta =
    sign * transactionQuantityDelta(row.transactionType, row.quantity);
  if (delta === 0) return entries;
  const map = new Map(entries.map((e) => [e.currency, e.quantity]));
  map.set(code, (map.get(code) ?? 0) + delta);
  return [...map.entries()]
    .map(([currency, quantity]) => ({ currency, quantity }))
    .filter((e) => e.quantity !== 0)
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

export function mergeLogbookQuantityUnit(
  current: LogbookQuantityUnit,
  symbol: string,
  countsTowardQty: boolean,
  sign: 1 | -1,
): LogbookQuantityUnit {
  if (!countsTowardQty || sign < 0) return current;
  const rowUnit = logbookQuantityUnitForSymbol(symbol);
  if (current === "none") return rowUnit;
  if (current === rowUnit) return current;
  return "mixed";
}

function parseLogbookAggregateNumber(
  value: string | number | null | undefined,
): number {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

export function sortLogbookTypeTotals(
  rows: LogbookTypeTotals[],
): LogbookTypeTotals[] {
  const order = new Map<string, number>(
    LOGBOOK_TRANSACTION_TYPE_ORDER.map((type, index) => [type, index]),
  );
  return [...rows].sort(
    (a, b) =>
      (order.get(a.transactionType) ?? 99) -
      (order.get(b.transactionType) ?? 99),
  );
}

export function mapLogbookTypeTotals(
  rows: {
    transactionType: string;
    count: number;
    totalQuantity: string | number | null | undefined;
    totalFee: string | number | null | undefined;
    totalTax: string | number | null | undefined;
    totalAmountEur: string | number | null | undefined;
    quantityCurrencies?: string[];
    quantityUnit?: LogbookQuantityUnit;
    quantityByCurrency?: LogbookQuantityByCurrency[];
  }[],
): LogbookTypeTotals[] {
  return sortLogbookTypeTotals(
    rows
      .filter((row) => row.count > 0)
      .map((row) => ({
        transactionType: row.transactionType,
        count: row.count,
        totalQuantity: parseLogbookAggregateNumber(row.totalQuantity),
        totalFee: parseLogbookAggregateNumber(row.totalFee),
        totalTax: parseLogbookAggregateNumber(row.totalTax),
        totalAmountEur: parseLogbookAggregateNumber(row.totalAmountEur),
        quantityCurrencies: row.quantityCurrencies ?? [],
        quantityUnit: row.quantityUnit ?? "none",
        quantityByCurrency: row.quantityByCurrency ?? [],
      })),
  );
}

type LogbookSymbolTypeAggregateRow = {
  symbol: string;
  name: string | null;
  transactionType: string;
  count: number;
  totalQuantity: string | number | null | undefined;
  totalFee: string | number | null | undefined;
  totalTax: string | number | null | undefined;
  totalAmountEur: string | number | null | undefined;
};

export function mapLogbookSymbolTotals(
  rows: LogbookSymbolTypeAggregateRow[],
): LogbookSymbolTotals[] {
  const bySymbol = new Map<string, LogbookSymbolTotals>();

  for (const row of rows) {
    if (row.count <= 0) continue;

    const typeTotals: LogbookTypeTotals = {
      transactionType: row.transactionType,
      count: row.count,
      totalQuantity: parseLogbookAggregateNumber(row.totalQuantity),
      totalFee: parseLogbookAggregateNumber(row.totalFee),
      totalTax: parseLogbookAggregateNumber(row.totalTax),
      totalAmountEur: parseLogbookAggregateNumber(row.totalAmountEur),
      quantityCurrencies: [],
      quantityUnit: "none",
      quantityByCurrency: [],
    };

    const existing = bySymbol.get(row.symbol);
    if (!existing) {
      bySymbol.set(row.symbol, {
        symbol: row.symbol,
        name: row.name,
        count: typeTotals.count,
        totalQuantity: typeTotals.totalQuantity,
        totalFee: typeTotals.totalFee,
        totalTax: typeTotals.totalTax,
        totalAmountEur: typeTotals.totalAmountEur,
        byType: [typeTotals],
      });
      continue;
    }

    existing.count += typeTotals.count;
    existing.totalQuantity += typeTotals.totalQuantity;
    existing.totalFee += typeTotals.totalFee;
    existing.totalTax += typeTotals.totalTax;
    existing.totalAmountEur += typeTotals.totalAmountEur;
    existing.byType.push(typeTotals);
    if (!existing.name && row.name) {
      existing.name = row.name;
    }
  }

  return [...bySymbol.values()]
    .map((entry) => ({
      ...entry,
      byType: sortLogbookTypeTotals(entry.byType),
    }))
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
}

export function buildLogbookSymbolTotalsMap(
  bySymbol: LogbookSymbolTotals[],
): Map<string, LogbookSymbolTotals> {
  return new Map(bySymbol.map((entry) => [entry.symbol, entry]));
}

/** Replace SQL delta sums with replay-aware net qty for grouped ticker subtotals. */
export function applyReplayNetQuantitiesToSymbolTotals(
  bySymbol: LogbookSymbolTotals[],
  replayNetBySymbol: Map<string, number>,
): LogbookSymbolTotals[] {
  if (replayNetBySymbol.size === 0) return bySymbol;

  return bySymbol.map((entry) => {
    if (!replayNetBySymbol.has(entry.symbol)) return entry;
    return {
      ...entry,
      totalQuantity: replayNetBySymbol.get(entry.symbol) ?? entry.totalQuantity,
    };
  });
}

function sumLogbookSymbolQuantities(bySymbol: LogbookSymbolTotals[]): number {
  return bySymbol.reduce((sum, entry) => sum + entry.totalQuantity, 0);
}

/**
 * Apply replay-aware nets to ticker groups and the filter grand-total qty.
 * SQL `sum(signed qty)` treats stock_split as 0, so a 5→125 split would keep
 * the pre-split 5 in Summe; grouped ticker nets already replay splits.
 */
export function applyReplayNetQuantitiesToFilterTotals(
  totals: LogbookFilterTotals,
  replayNetBySymbol: Map<string, number>,
): LogbookFilterTotals {
  if (replayNetBySymbol.size === 0) return totals;

  const bySymbol = applyReplayNetQuantitiesToSymbolTotals(
    totals.bySymbol,
    replayNetBySymbol,
  );

  // Cash footer qty is native currency units via quantityByCurrency.
  // Empty bySymbol would sum to 0 and clobber the SQL total.
  if (totals.quantityUnit === "cash" || bySymbol.length === 0) {
    return { ...totals, bySymbol };
  }

  return {
    ...totals,
    bySymbol,
    totalQuantity: sumLogbookSymbolQuantities(bySymbol),
  };
}

export function mapLogbookFilterTotals(
  row: {
    totalQuantity: string | number | null | undefined;
    totalFee: string | number | null | undefined;
    totalTax: string | number | null | undefined;
    totalAmountEur: string | number | null | undefined;
    quantityCurrencies?: string[];
    quantityUnit?: LogbookQuantityUnit;
    quantityByCurrency?: LogbookQuantityByCurrency[];
  },
  byTypeRows: Parameters<typeof mapLogbookTypeTotals>[0] = [],
  bySymbolRows: LogbookSymbolTypeAggregateRow[] = [],
): LogbookFilterTotals {
  const quantityByCurrency = row.quantityByCurrency ?? [];
  const quantityCurrencies =
    row.quantityCurrencies ?? quantityByCurrency.map((entry) => entry.currency);
  return {
    totalQuantity: parseLogbookAggregateNumber(row.totalQuantity),
    totalFee: parseLogbookAggregateNumber(row.totalFee),
    totalTax: parseLogbookAggregateNumber(row.totalTax),
    totalAmountEur: parseLogbookAggregateNumber(row.totalAmountEur),
    byType: mapLogbookTypeTotals(byTypeRows),
    bySymbol: mapLogbookSymbolTotals(bySymbolRows),
    quantityCurrencies,
    quantityUnit: row.quantityUnit ?? "none",
    quantityByCurrency,
  };
}

/** Attach per-type quantity meta after SQL aggregates. */
export function applyQuantityMetaToTypeTotals(
  byType: LogbookTypeTotals[],
  metaByType: Map<
    string,
    {
      quantityCurrencies: string[];
      quantityUnit: LogbookQuantityUnit;
      quantityByCurrency: LogbookQuantityByCurrency[];
    }
  >,
): LogbookTypeTotals[] {
  if (metaByType.size === 0) return byType;
  return byType.map((entry) => {
    const meta = metaByType.get(entry.transactionType);
    if (!meta) return entry;
    return {
      ...entry,
      quantityCurrencies: meta.quantityCurrencies,
      quantityUnit: meta.quantityUnit,
      quantityByCurrency: meta.quantityByCurrency,
    };
  });
}

/** @deprecated Use applyQuantityMetaToTypeTotals */
export function applyQuantityCurrenciesToTypeTotals(
  byType: LogbookTypeTotals[],
  currenciesByType: Map<string, string[]>,
): LogbookTypeTotals[] {
  if (currenciesByType.size === 0) return byType;
  return byType.map((entry) => ({
    ...entry,
    quantityCurrencies:
      currenciesByType.get(entry.transactionType) ?? entry.quantityCurrencies,
  }));
}
