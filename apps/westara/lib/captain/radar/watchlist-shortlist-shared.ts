/** Client-safe watchlist shortlist selection helpers (max 3 for stock intelligence API). */

export const WATCHLIST_SHORTLIST_MAX = 3;

export function normalizeWatchlistSymbol(symbol: string): string {
  return symbol.trim().toUpperCase();
}

/**
 * Toggle a symbol in the shortlist. Caps at WATCHLIST_SHORTLIST_MAX.
 * Returns next selection; if adding beyond max, returns previous unchanged.
 */
export function toggleWatchlistShortlist(
  selected: readonly string[],
  symbol: string,
  max = WATCHLIST_SHORTLIST_MAX,
): { next: string[]; rejected: boolean } {
  const sym = normalizeWatchlistSymbol(symbol);
  if (!sym) return { next: [...selected], rejected: false };

  const upper = selected.map(normalizeWatchlistSymbol);
  const idx = upper.indexOf(sym);
  if (idx >= 0) {
    return {
      next: upper.filter((_, i) => i !== idx),
      rejected: false,
    };
  }
  if (upper.length >= max) {
    return { next: [...upper], rejected: true };
  }
  return { next: [...upper, sym], rejected: false };
}

export function isInWatchlistShortlist(
  selected: readonly string[],
  symbol: string,
): boolean {
  const sym = normalizeWatchlistSymbol(symbol);
  return selected.some((s) => normalizeWatchlistSymbol(s) === sym);
}

export type WatchlistFleetMomentumHint = {
  score: number | null;
  signal: "strong" | "neutral" | "weak" | null;
};

/** Build symbol → fleet radar momentum for symbols that appear in both lists. */
export function buildWatchlistFleetMomentumMap(
  scanRows: readonly {
    symbol: string;
    compositeScore: number | null;
    signal: "strong" | "neutral" | "weak" | null;
  }[],
): Record<string, WatchlistFleetMomentumHint> {
  const out: Record<string, WatchlistFleetMomentumHint> = {};
  for (const row of scanRows) {
    const key = normalizeWatchlistSymbol(row.symbol);
    if (!key) continue;
    out[key] = {
      score: row.compositeScore,
      signal: row.signal,
    };
  }
  return out;
}
