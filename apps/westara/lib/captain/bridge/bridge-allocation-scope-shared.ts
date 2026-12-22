/**
 * Anlagen allocation book. Vermögen keeps the full asset slices.
 * The donut center is the scoped gold total, wired on the Übersicht page.
 */

import { allocationClassKeyForHolding } from "@/lib/captain/bridge/bridge-allocation-class-shared";
import { isCashAllocationKey } from "@/lib/captain/bridge/bridge-allocation-legend-shared";
import {
  type BridgeAllocationHoldingRow,
  type BridgeAllocationHoldingSource,
  type BridgeAllocationHoldingsOptions,
  type BridgeAllocationSlice,
  buildBridgeAllocationHoldings,
  isBridgeCashHolding,
} from "@/lib/captain/bridge/bridge-shared";

export type BridgeAllocationGlanceRow = {
  assetClass: string;
  marketValue: number | null;
  symbol?: string | null;
  name?: string | null;
  isin?: string | null;
  quoteMode?: string | null;
  instrumentIsin?: string | null;
  accountType?: string | null;
};

export type BridgeAllocationGlance = {
  classCount: number;
  positionCount: number;
};

/**
 * Book behind Allokation: distinct Klassen and positions with value.
 * Counts the source book, not donut slices. A class under 3% still counts
 * after the chart folds it into Sonstige. Sachwerte and loans given are
 * classes on the full chart, not positions. Giro, savings, and other fiat
 * books are one Position and the Bargeld Klasse.
 * Anlagen drops cash and both.
 */
export function bridgeAllocationGlance(
  rows: readonly BridgeAllocationGlanceRow[],
  options?: {
    invested?: boolean;
    illiquidNet?: number;
    illiquidContributing?: number;
    receivableNet?: number;
  },
): BridgeAllocationGlance {
  const invested = options?.invested === true;
  const classes = new Set<string>();
  let positionCount = 0;
  let fiatPosition = false;

  for (const row of rows) {
    const value = row.marketValue;
    if (value == null || !Number.isFinite(value) || value === 0) continue;
    const isCash = isBridgeCashHolding({
      assetClass: row.assetClass,
      symbol: row.symbol ?? "",
      accountType: row.accountType,
    });
    if (isCash) {
      if (invested) continue;
      // Giro, savings, and other fiat books share one slice of the count.
      fiatPosition = true;
      classes.add("cash");
      continue;
    }
    // Securities need a positive value. A card liability is not a position.
    if (!(value > 0)) continue;
    positionCount += 1;
    classes.add(
      allocationClassKeyForHolding({
        assetClass: row.assetClass,
        isin: row.instrumentIsin ?? row.isin,
        name: row.name,
        symbol: row.symbol,
        quoteMode: row.quoteMode,
      }),
    );
  }

  if (fiatPosition) positionCount += 1;

  if (!invested) {
    const illiquidNet = options?.illiquidNet ?? 0;
    const contributing = options?.illiquidContributing ?? 0;
    if (contributing > 0 && illiquidNet !== 0 && Number.isFinite(illiquidNet)) {
      classes.add("illiquid");
    }
    const receivableNet = options?.receivableNet ?? 0;
    if (receivableNet > 0 && Number.isFinite(receivableNet)) {
      classes.add("receivables");
    }
  }

  return { classCount: classes.size, positionCount };
}

/** Drop cash and Sachwerte. Percentages use the invested sleeve. */
export function investedBridgeAllocationSlices(
  slices: readonly BridgeAllocationSlice[],
  investedAum: number,
): BridgeAllocationSlice[] {
  if (!(investedAum > 0)) return [];
  return slices
    .filter(
      (slice) =>
        slice.value > 0 &&
        slice.key !== "illiquid" &&
        slice.key !== "receivables" &&
        !isCashAllocationKey(slice.key),
    )
    .map((slice) => ({
      ...slice,
      pct: (slice.value / investedAum) * 100,
    }))
    .sort((a, b) => b.value - a.value);
}

/**
 * Holdings donut for Anlagen. Cash is omitted before the top-N cap
 * so a large giro cannot take a named slot from an equity.
 */
export function buildInvestedBridgeAllocationHoldings(
  rows: readonly BridgeAllocationHoldingSource[],
  investedAum: number,
  options?: BridgeAllocationHoldingsOptions,
): BridgeAllocationHoldingRow[] {
  return buildBridgeAllocationHoldings(
    rows.filter((row) => !isBridgeCashHolding(row)),
    investedAum,
    options,
  );
}
