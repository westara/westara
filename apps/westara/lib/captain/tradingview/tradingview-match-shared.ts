import { normalizeTradingViewSymbol } from "@/lib/captain/tradingview/tradingview-payload-shared";

export type TradingViewHoldingCandidate = {
  id: string;
  accountId: string;
  symbol: string;
};

/**
 * One clear holding, or none. Several matches stay unlinked so a webhook
 * cannot pick a book for the captain.
 */
export function pickTradingViewHoldingMatch(
  symbol: string | null,
  rows: readonly TradingViewHoldingCandidate[],
): { holdingId: string; accountId: string } | null {
  const normalized = symbol ? normalizeTradingViewSymbol(symbol) : null;
  if (!normalized || rows.length === 0) return null;

  const exact = rows.filter((row) => row.symbol.toUpperCase() === normalized);
  if (exact.length === 1) {
    const match = exact[0];
    if (!match) return null;
    return { holdingId: match.id, accountId: match.accountId };
  }
  if (exact.length > 1) return null;

  const alertSuffix = listingSuffix(normalized);
  const loose = rows.filter((row) => {
    const upper = row.symbol.toUpperCase();
    const rowSuffix = listingSuffix(upper);
    const oneBare = (alertSuffix == null) !== (rowSuffix == null);
    if (!oneBare) return false;
    return stripListingSuffix(upper) === stripListingSuffix(normalized);
  });
  if (loose.length !== 1) return null;
  const match = loose[0];
  if (!match) return null;
  return { holdingId: match.id, accountId: match.accountId };
}

function listingSuffix(symbol: string): string | null {
  const match = /\.([A-Z0-9]{1,8})$/.exec(symbol);
  return match?.[1] ?? null;
}

function stripListingSuffix(symbol: string): string {
  return symbol.replace(/\.[A-Z0-9]{1,8}$/, "");
}
