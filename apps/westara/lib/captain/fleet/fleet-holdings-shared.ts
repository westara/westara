import { SELECTABLE_ASSET_CLASS_OPTIONS } from "@/lib/captain/core/asset-class-shared";
import type { AssetClass } from "@/lib/captain/core/types";

export type HoldingFormValues = {
  accountId: string;
  symbol: string;
  name: string;
  assetClass: AssetClass;
  quantity: string;
  avgCost: string;
  lastPrice: string;
  notes: string;
};

export const ASSET_CLASS_OPTIONS = SELECTABLE_ASSET_CLASS_OPTIONS;

export function normalizeHoldingSymbol(symbol: string) {
  return symbol.trim().toUpperCase();
}

export function parseOptionalNumber(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(/\s/g, "").replace(",", ".");
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

export type HoldingMetrics = {
  costBasis: number | null;
  marketValue: number | null;
  unrealizedPnl: number | null;
  unrealizedPct: number | null;
};

/** holdings.unrealized_pct is numeric(8,4) — clamp to avoid DB overflow. */
const MAX_HOLDING_PCT = 9999.9999;

function clampHoldingPct(value: number | null): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.max(-MAX_HOLDING_PCT, Math.min(MAX_HOLDING_PCT, value));
}

export function computeHoldingMetrics(
  quantity: number,
  avgCost: number | null,
  lastPrice: number | null,
): HoldingMetrics {
  const costBasis = avgCost != null ? quantity * avgCost : null;
  const marketValue =
    lastPrice != null
      ? quantity * lastPrice
      : costBasis != null
        ? costBasis
        : null;

  let unrealizedPnl: number | null = null;
  let unrealizedPct: number | null = null;

  if (costBasis != null && marketValue != null) {
    unrealizedPnl = marketValue - costBasis;
    unrealizedPct = clampHoldingPct(
      costBasis > 0 ? (unrealizedPnl / costBasis) * 100 : null,
    );
  }

  return { costBasis, marketValue, unrealizedPnl, unrealizedPct };
}

/**
 * Per-share unrealized P&L from unit cost and last price.
 * Both args must be the **same currency unit** (prefer native mark + avgCost).
 * % is unrealizedPct (base totals).
 */
export function computeSharePnl(
  avgCost: number | null,
  lastPriceSameUnit: number | null,
): number | null {
  if (avgCost == null || lastPriceSameUnit == null) return null;
  return lastPriceSameUnit - avgCost;
}

export function toDecimalString(
  value: number | null | undefined,
): string | null {
  if (value == null || !Number.isFinite(value)) return null;
  return String(value);
}
