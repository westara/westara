import "server-only";

import { getFxMetadata, getFxRatesToBase } from "@/lib/captain/fx/fx-service";
import {
  buildFxRateInfoMap,
  DEFAULT_PORTFOLIO_BASE,
} from "@/lib/captain/fx/fx-shared";
import {
  aggregatePortfolio,
  type HoldingInput,
  type PortfolioSummary,
} from "@/lib/captain/portfolio/calculations-shared";

export type {
  EnrichedHolding,
  HoldingInput,
  PortfolioSummary,
} from "@/lib/captain/portfolio/calculations-shared";

export async function calculatePortfolioSummary(
  holdings: HoldingInput[],
  baseCurrency: string = DEFAULT_PORTFOLIO_BASE,
): Promise<PortfolioSummary> {
  const base = baseCurrency.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
  const currencies = holdings.map((h) => h.currency || base);
  const [fxRates, fxMeta] = await Promise.all([
    getFxRatesToBase(currencies, base),
    getFxMetadata(base),
  ]);

  return aggregatePortfolio(holdings, fxRates, base, {
    asOf: fxMeta.fetchedAt,
    stale: fxMeta.stale,
    referenceDate: fxMeta.referenceDate,
    rateInfo: buildFxRateInfoMap(fxMeta.rates),
  });
}

/** Map fleet rows to holding inputs for portfolio aggregation. */
export function fleetRowsToHoldingInputs(
  rows: Array<{
    id: string;
    symbol: string;
    name?: string | null;
    accountId: string;
    assetClass: string;
    currency: string;
    quantity: number;
    avgCost: number | null;
    costBasis: number | null;
    /** True portfolio-base cost from amountEur; never reuse native costBasis. */
    costBasisBase?: number | null;
    lastPrice: number | null;
    lastPriceNative?: number | null;
    marketValue: number | null;
    unrealizedPnl: number | null;
    unrealizedPct: number | null;
    weightPct: number | null;
  }>,
): HoldingInput[] {
  return rows.map((row) => ({
    id: row.id,
    symbol: row.symbol,
    name: row.name,
    accountId: row.accountId,
    assetClass: row.assetClass,
    currency: row.currency,
    quantity: row.quantity,
    avgCost: row.avgCost,
    costBasis: row.costBasis,
    // Prefer amountEur-derived base cost. Do not fall back to native costBasis
    // here — that mixed currencies and skipped FX in enrichHolding.
    costBasisBase: row.costBasisBase ?? null,
    lastPrice: row.lastPrice,
    lastPriceNative: row.lastPriceNative ?? row.lastPrice,
    marketValue: row.marketValue,
    unrealizedPnl: row.unrealizedPnl,
    unrealizedPct: row.unrealizedPct,
    weightPct: row.weightPct,
  }));
}
