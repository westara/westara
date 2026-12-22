import { computeHoldingMetrics } from "@/lib/captain/fleet/fleet-holdings-shared";

export type MarkToMarketInput = {
  quantity: number;
  avgCost: number | null;
  costBasisBase?: number | null;
  assetClass: string;
  currency?: string;
  fxRate?: number;
  cachedPriceNative: number | null;
  storedLastPriceNative: number | null;
  storedLastPrice: number | null;
  storedMarketValue: number | null;
};

export type MarkToMarketResult = {
  lastPriceNative: number;
  lastPrice: number;
  marketValueNative: number;
  marketValue: number;
  costBasis: number | null;
  unrealizedPnl: number | null;
  unrealizedPct: number | null;
};

/** Derive fleet mark-to-market fields from quantity, costs, native quote, and FX to base. */
export function markHoldingToMarket(
  input: MarkToMarketInput,
): MarkToMarketResult {
  const {
    quantity,
    avgCost,
    costBasisBase,
    assetClass,
    fxRate = 1,
    cachedPriceNative,
    storedLastPriceNative,
    storedLastPrice,
    storedMarketValue,
  } = input;

  const rate = Number.isFinite(fxRate) && fxRate > 0 ? fxRate : 1;

  if (assetClass === "cash") {
    const lastPriceNative =
      avgCost ??
      storedLastPriceNative ??
      (rate === 1 ? storedLastPrice : null) ??
      1;
    // Cash qty is native. Convert with FX — never treat a stored EUR mark
    // as already-base when rate ≠ 1 (USD/BTC profile).
    const marketValueNative = quantity;
    const costBasisNative =
      avgCost != null ? quantity * avgCost : marketValueNative;
    const costBasis =
      costBasisBase ??
      (costBasisNative != null ? costBasisNative * rate : null);
    const marketValue = marketValueNative * rate;
    const metrics = computeHoldingMetrics(
      quantity,
      costBasis != null && quantity > 0 ? costBasis / quantity : null,
      quantity > 0 ? marketValue / quantity : lastPriceNative * rate,
    );
    return {
      lastPriceNative,
      lastPrice: lastPriceNative * rate,
      marketValueNative,
      marketValue,
      costBasis: metrics.costBasis ?? costBasis,
      unrealizedPnl: metrics.unrealizedPnl,
      unrealizedPct: metrics.unrealizedPct,
    };
  }

  // Prefer cache / stored *native* marks. Do not fall back to storedLastPrice
  // (portfolio base) when FX rate ≠ 1 — that mixed EUR marks into USD/CAD books.
  const lastPriceNative =
    cachedPriceNative != null && cachedPriceNative > 0
      ? cachedPriceNative
      : storedLastPriceNative != null && storedLastPriceNative > 0
        ? storedLastPriceNative
        : rate === 1 && storedLastPrice != null && storedLastPrice > 0
          ? storedLastPrice
          : null;

  const marketValueNative =
    lastPriceNative != null
      ? quantity * lastPriceNative
      : storedMarketValue != null
        ? storedMarketValue / rate
        : costBasisBase != null
          ? costBasisBase / rate
          : avgCost != null
            ? quantity * avgCost
            : 0;

  const marketValue =
    lastPriceNative != null
      ? marketValueNative * rate
      : (storedMarketValue ?? (costBasisBase != null ? costBasisBase : null));

  const costBasisNative = avgCost != null ? quantity * avgCost : null;
  const costBasis =
    costBasisBase ?? (costBasisNative != null ? costBasisNative * rate : null);

  const metrics = computeHoldingMetrics(
    quantity,
    costBasis != null && quantity > 0 ? costBasis / quantity : null,
    quantity > 0 ? (marketValue ?? 0) / quantity : null,
  );

  return {
    lastPriceNative: lastPriceNative ?? 0,
    lastPrice: (lastPriceNative ?? 0) * rate,
    marketValueNative,
    marketValue: metrics.marketValue ?? marketValue ?? 0,
    costBasis: metrics.costBasis ?? costBasis,
    unrealizedPnl: metrics.unrealizedPnl,
    unrealizedPct: metrics.unrealizedPct,
  };
}
