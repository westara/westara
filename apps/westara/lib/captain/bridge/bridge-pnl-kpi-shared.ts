/**
 * Pure helpers for Bridge open / closed P&L KPI (client-safe).
 */

export type BridgeOpenPnlInput = {
  totalUnrealizedPnlBase: number;
  totalUnrealizedPnlPct: number;
  totalCostBasisBase: number;
};

/**
 * Open-book unrealized P&L only when cost basis is known.
 * Zero cost with positive AUM would otherwise look like “+100% AUM” as P&L.
 */
export function resolveBridgeOpenPnl(
  input: BridgeOpenPnlInput,
): { pnl: number; pct: number } | null {
  if (
    !Number.isFinite(input.totalCostBasisBase) ||
    input.totalCostBasisBase <= 0
  ) {
    return null;
  }
  if (
    !Number.isFinite(input.totalUnrealizedPnlBase) ||
    !Number.isFinite(input.totalUnrealizedPnlPct)
  ) {
    return null;
  }
  return {
    pnl: input.totalUnrealizedPnlBase,
    pct: input.totalUnrealizedPnlPct,
  };
}

export type BridgeClosedYtdSummary = {
  year: number;
  /** Gross realized P&L YTD — same hero number as Closed report. */
  totalRealizedPnl: number;
  count: number;
};
