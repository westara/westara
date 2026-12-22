/**
 * Logbook chrome filter totals: SQL aggregates vs split-aware replay.
 * Blind SUM(quantity) is wrong after stock_split; replay only those positions.
 */

import {
  classifyLogbookQuantityUnit,
  collectLogbookQuantityCurrencies,
  type LogbookQuantityByCurrency,
  type LogbookQuantityUnit,
  normalizeLogbookQuantityCurrency,
} from "@/lib/captain/reports/logbook-quantity-shared";
import { logbookCountsTowardPositionQuantity } from "@/lib/captain/reports/logbook-row-shared";

export function logbookFilterTotalsNeedSplitReplay(
  typeBreakdown: ReadonlyArray<{ transactionType: string }>,
): boolean {
  return typeBreakdown.some(
    (row) => String(row.transactionType) === "stock_split",
  );
}

export type LogbookFilterCurrencyAggregate = {
  transactionType: string;
  currency: string;
  totalQuantity: string | number | null | undefined;
};

export type LogbookFilterSymbolTypeRow = {
  transactionType: string;
  symbol: string;
};

function parseSignedQuantity(
  value: string | number | null | undefined,
): number {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** Currencies among qty-relevant types (SQL group-by rows, already signed). */
export function quantityCurrenciesFromSignedAggregates(
  rows: readonly LogbookFilterCurrencyAggregate[],
): string[] {
  return collectLogbookQuantityCurrencies(
    rows.map((row) => ({
      transactionType: String(row.transactionType),
      currency: row.currency,
    })),
  );
}

/**
 * Signed qty per ISO currency. `totalQuantity` is already cash-flow signed
 * (do not run transactionQuantityDelta again).
 */
export function quantityByCurrencyFromSignedAggregates(
  rows: readonly LogbookFilterCurrencyAggregate[],
): LogbookQuantityByCurrency[] {
  const map = new Map<string, number>();
  for (const row of rows) {
    if (!logbookCountsTowardPositionQuantity(String(row.transactionType))) {
      continue;
    }
    const code = normalizeLogbookQuantityCurrency(row.currency);
    if (!code) continue;
    const qty = parseSignedQuantity(row.totalQuantity);
    if (qty === 0) continue;
    map.set(code, (map.get(code) ?? 0) + qty);
  }
  return [...map.entries()]
    .map(([currency, quantity]) => ({ currency, quantity }))
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

export function quantityMetaByTypeFromSignedAggregates(
  currencyRows: readonly LogbookFilterCurrencyAggregate[],
  symbolRows: readonly LogbookFilterSymbolTypeRow[],
): Map<
  string,
  {
    quantityCurrencies: string[];
    quantityUnit: LogbookQuantityUnit;
    quantityByCurrency: LogbookQuantityByCurrency[];
  }
> {
  const types = new Set<string>();
  for (const row of currencyRows) types.add(String(row.transactionType));
  for (const row of symbolRows) types.add(String(row.transactionType));

  const result = new Map<
    string,
    {
      quantityCurrencies: string[];
      quantityUnit: LogbookQuantityUnit;
      quantityByCurrency: LogbookQuantityByCurrency[];
    }
  >();
  for (const type of types) {
    if (!logbookCountsTowardPositionQuantity(type)) continue;
    const typeCurrency = currencyRows.filter(
      (row) => String(row.transactionType) === type,
    );
    const typeSymbols = symbolRows.filter(
      (row) => String(row.transactionType) === type,
    );
    result.set(type, {
      quantityCurrencies: quantityCurrenciesFromSignedAggregates(typeCurrency),
      quantityUnit: classifyLogbookQuantityUnit(typeSymbols),
      quantityByCurrency: quantityByCurrencyFromSignedAggregates(typeCurrency),
    });
  }
  return result;
}

export function logbookFilterQuantityMetaFromAggregates(
  currencyRows: readonly LogbookFilterCurrencyAggregate[],
  symbolRows: readonly LogbookFilterSymbolTypeRow[],
): {
  quantityCurrencies: string[];
  quantityUnit: LogbookQuantityUnit;
  quantityByCurrency: LogbookQuantityByCurrency[];
  quantityMetaByType: Map<
    string,
    {
      quantityCurrencies: string[];
      quantityUnit: LogbookQuantityUnit;
      quantityByCurrency: LogbookQuantityByCurrency[];
    }
  >;
} {
  return {
    quantityCurrencies: quantityCurrenciesFromSignedAggregates(currencyRows),
    quantityUnit: classifyLogbookQuantityUnit(symbolRows),
    quantityByCurrency: quantityByCurrencyFromSignedAggregates(currencyRows),
    quantityMetaByType: quantityMetaByTypeFromSignedAggregates(
      currencyRows,
      symbolRows,
    ),
  };
}
