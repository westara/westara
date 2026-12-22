import { computeHoldingMetrics } from "@/lib/captain/fleet/fleet-holdings-shared";
import {
  amountInBaseCurrency,
  DEFAULT_PORTFOLIO_BASE,
  type FxRateInfoMap,
} from "@/lib/captain/fx/fx-shared";

export type HoldingInput = {
  id?: string;
  symbol: string;
  name?: string | null;
  accountId: string;
  assetClass: string;
  currency: string;
  quantity: number;
  avgCost: number | null;
  costBasis: number | null;
  costBasisBase: number | null;
  lastPrice: number | null;
  lastPriceNative: number | null;
  marketValue: number | null;
  unrealizedPnl: number | null;
  unrealizedPct: number | null;
  weightPct: number | null;
};

export type EnrichedHolding = HoldingInput & {
  currentPrice: number | null;
  fxRate: number;
  /** True when a foreign holding has no positive rate. It is not in the totals. */
  fxMissing: boolean;
  marketValueNative: number | null;
  costBasisNative: number | null;
  marketValueBase: number;
  costBasisBase: number;
  unrealizedPnlBase: number;
  unrealizedPnlPct: number;
  allocationPct: number;
};

export type PortfolioSummary = {
  baseCurrency: string;
  totalMarketValueBase: number;
  totalCostBasisBase: number;
  totalUnrealizedPnlBase: number;
  totalUnrealizedPnlPct: number;
  fxAsOf: string | null;
  fxStale: boolean;
  /** ECB reference-rate observation date when FX shown is a daily reference. */
  fxReferenceDate: string | null;
  /** Own source per resolved currency; labels read this, never the page date. */
  fxRateInfo: FxRateInfoMap;
  /** Holdings left out of the converted totals because the rate is missing. */
  fxMissingCount: number;
  enrichedHoldings: EnrichedHolding[];
  byAccount: Record<
    string,
    { marketValueBase: number; allocationPct: number; count: number }
  >;
  byAssetClass: Record<
    string,
    { marketValueBase: number; allocationPct: number; count: number }
  >;
};

function nativePriceForHolding(holding: HoldingInput): number | null {
  if (holding.assetClass === "cash") {
    return holding.avgCost ?? holding.lastPriceNative ?? holding.lastPrice ?? 1;
  }
  return (
    holding.lastPriceNative ??
    holding.lastPrice ??
    (holding.quantity > 0 && holding.marketValue != null
      ? holding.marketValue / holding.quantity
      : null)
  );
}

function nativeCostBasis(holding: HoldingInput): number | null {
  if (holding.avgCost != null) {
    return holding.quantity * holding.avgCost;
  }
  return holding.costBasis;
}

function positiveFxRate(rate: number | null | undefined): number | null {
  if (rate == null || !Number.isFinite(rate) || rate <= 0) return null;
  return rate;
}

/**
 * Copy enriched FX onto a fleet or bridge row.
 * A missing rate stays out of the converted money. The row is flagged, not booked at 1.
 */
export function applyHoldingFx<
  T extends {
    fxRate?: number;
    marketValueNative?: number | null;
    marketValue: number | null;
    costBasis: number | null;
    unrealizedPnl: number | null;
    unrealizedPct: number | null;
    weightPct: number | null;
  },
>(row: T, enriched: EnrichedHolding): T {
  if (enriched.fxMissing) {
    return {
      ...row,
      fxRate: undefined,
      marketValueNative: enriched.marketValueNative,
      marketValue: null,
      costBasis: null,
      unrealizedPnl: null,
      unrealizedPct: null,
      weightPct: null,
    };
  }
  return {
    ...row,
    fxRate: enriched.fxRate,
    marketValueNative: enriched.marketValueNative,
    marketValue: enriched.marketValueBase,
    costBasis: enriched.costBasisBase,
    unrealizedPnl: enriched.unrealizedPnlBase,
    unrealizedPct: enriched.unrealizedPnlPct,
    weightPct: enriched.allocationPct,
  };
}

function holdingLeftOutForMissingFx(
  holding: HoldingInput,
  totalMarketValueBase: number,
): EnrichedHolding {
  const currentPrice = nativePriceForHolding(holding);
  const marketValueNative =
    holding.assetClass === "cash"
      ? holding.quantity
      : currentPrice != null
        ? holding.quantity * currentPrice
        : null;
  return {
    ...holding,
    currentPrice,
    fxRate: 0,
    fxMissing: true,
    marketValueNative,
    costBasisNative: nativeCostBasis(holding),
    marketValueBase: 0,
    costBasisBase: 0,
    unrealizedPnlBase: 0,
    unrealizedPnlPct: 0,
    allocationPct: 0,
    marketValue: null,
    costBasis: null,
    unrealizedPnl: null,
    unrealizedPct: null,
    weightPct: totalMarketValueBase > 0 ? 0 : (holding.weightPct ?? 0),
    lastPrice: currentPrice,
  };
}

/** Pure enrichment: apply FX and compute base-currency metrics for one holding. */
export function enrichHolding(
  holding: HoldingInput,
  fxRate: number | null,
  totalMarketValueBase: number,
): EnrichedHolding {
  const rate = positiveFxRate(fxRate);
  if (rate == null) {
    return holdingLeftOutForMissingFx(holding, totalMarketValueBase);
  }
  const currentPrice = nativePriceForHolding(holding);
  const costBasisNative = nativeCostBasis(holding);

  let marketValueNative: number | null = null;
  if (holding.assetClass === "cash") {
    marketValueNative = holding.quantity;
  } else if (currentPrice != null) {
    marketValueNative = holding.quantity * currentPrice;
  } else if (holding.marketValue != null && rate !== 1) {
    marketValueNative = holding.marketValue / rate;
  } else {
    marketValueNative = holding.marketValue;
  }

  const costBasisBase =
    holding.costBasisBase ??
    (costBasisNative != null ? costBasisNative * rate : holding.costBasis) ??
    0;

  const marketValueBase =
    marketValueNative != null
      ? marketValueNative * rate
      : (holding.marketValue ?? 0);

  const metrics = computeHoldingMetrics(
    holding.quantity,
    costBasisBase > 0 ? costBasisBase / holding.quantity : null,
    holding.quantity > 0 ? marketValueBase / holding.quantity : null,
  );

  const unrealizedPnlBase =
    metrics.unrealizedPnl ??
    holding.unrealizedPnl ??
    marketValueBase - costBasisBase;
  const unrealizedPnlPct =
    metrics.unrealizedPct ??
    holding.unrealizedPct ??
    (costBasisBase > 0 ? (unrealizedPnlBase / costBasisBase) * 100 : 0);

  const allocationPct =
    totalMarketValueBase > 0
      ? (marketValueBase / totalMarketValueBase) * 100
      : (holding.weightPct ?? 0);

  return {
    ...holding,
    currentPrice,
    fxRate: rate,
    fxMissing: false,
    marketValueNative,
    costBasisNative,
    marketValueBase,
    costBasisBase,
    unrealizedPnlBase,
    unrealizedPnlPct,
    allocationPct,
    marketValue: marketValueBase,
    costBasis: costBasisBase,
    unrealizedPnl: unrealizedPnlBase,
    unrealizedPct: unrealizedPnlPct,
    weightPct: allocationPct,
    lastPrice: currentPrice,
  };
}

export function aggregatePortfolio(
  holdings: HoldingInput[],
  fxRates: Map<string, number>,
  baseCurrency: string = DEFAULT_PORTFOLIO_BASE,
  fxMeta?: {
    asOf: string | null;
    stale: boolean;
    referenceDate?: string | null;
    rateInfo?: FxRateInfoMap;
  },
): PortfolioSummary {
  const base = baseCurrency.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;

  const prelim = holdings.map((h) => {
    const currency = h.currency.trim().toUpperCase() || base;
    const rate = currency === base ? 1 : positiveFxRate(fxRates.get(currency));
    const currentPrice = nativePriceForHolding(h);
    let mvNative: number | null = null;
    if (h.assetClass === "cash") mvNative = h.quantity;
    else if (currentPrice != null) mvNative = h.quantity * currentPrice;
    else if (h.marketValue != null && rate != null) {
      mvNative = h.marketValue / rate;
    }
    // No rate: leave the position out. A stored mark is not a 1:1 conversion.
    const mvBase =
      rate == null
        ? 0
        : mvNative != null
          ? (amountInBaseCurrency(mvNative, currency, base, fxRates) ?? 0)
          : (h.marketValue ?? 0);
    return { holding: h, rate, mvBase };
  });

  const totalMarketValueBase = prelim.reduce((s, p) => s + p.mvBase, 0);

  const enrichedHoldings = prelim.map(({ holding, rate }) =>
    enrichHolding(holding, rate, totalMarketValueBase),
  );

  const byAccount: PortfolioSummary["byAccount"] = {};
  const byAssetClass: PortfolioSummary["byAssetClass"] = {};

  const fxMissingCount = enrichedHoldings.filter((row) => row.fxMissing).length;

  for (const row of enrichedHoldings) {
    if (row.fxMissing) continue;
    const acct = byAccount[row.accountId] ?? {
      marketValueBase: 0,
      allocationPct: 0,
      count: 0,
    };
    acct.marketValueBase += row.marketValueBase;
    acct.count += 1;
    byAccount[row.accountId] = acct;

    const cls = byAssetClass[row.assetClass] ?? {
      marketValueBase: 0,
      allocationPct: 0,
      count: 0,
    };
    cls.marketValueBase += row.marketValueBase;
    cls.count += 1;
    byAssetClass[row.assetClass] = cls;
  }

  for (const bucket of Object.values(byAccount)) {
    bucket.allocationPct =
      totalMarketValueBase > 0
        ? (bucket.marketValueBase / totalMarketValueBase) * 100
        : 0;
  }
  for (const bucket of Object.values(byAssetClass)) {
    bucket.allocationPct =
      totalMarketValueBase > 0
        ? (bucket.marketValueBase / totalMarketValueBase) * 100
        : 0;
  }

  const totalCostBasisBase = enrichedHoldings.reduce(
    (s, h) => s + h.costBasisBase,
    0,
  );
  const totalUnrealizedPnlBase = totalMarketValueBase - totalCostBasisBase;

  return {
    baseCurrency: base,
    totalMarketValueBase,
    totalCostBasisBase,
    totalUnrealizedPnlBase,
    totalUnrealizedPnlPct:
      totalCostBasisBase > 0
        ? (totalUnrealizedPnlBase / totalCostBasisBase) * 100
        : 0,
    fxAsOf: fxMeta?.asOf ?? null,
    fxStale: fxMeta?.stale ?? false,
    fxReferenceDate: fxMeta?.referenceDate ?? null,
    fxRateInfo: fxMeta?.rateInfo ?? {},
    fxMissingCount,
    enrichedHoldings,
    byAccount,
    byAssetClass,
  };
}
