/**
 * Pure helpers: keep live Price listing when bulk-renaming logbook Symbol.
 * Symbol (label) ≠ pricingTicker (feed) — rename must not orphan the feed row.
 */

import { listingLooksLikeSilentNicknameDefault } from "@/lib/captain/reports/logbook-instrument-attach-shared";

export type BulkInstrumentFeedRef = {
  symbol: string;
  name: string | null;
  assetClass: string;
  pricingTicker: string;
  isin: string | null;
  wkn: string | null;
  coingeckoId: string | null;
  quoteVerifiedAt: Date | string | null;
};

export function hasUsablePricingTicker(
  pricingTicker: string | null | undefined,
): boolean {
  return Boolean(pricingTicker?.trim());
}

/** Distinct previous symbols in a bulk rename that differ from the new Symbol. */
export function collectOldSymbolsForRename(
  rowSymbols: readonly string[],
  newSymbol: string,
): string[] {
  const next = newSymbol.trim().toUpperCase();
  if (!next) return [];
  const set = new Set<string>();
  for (const raw of rowSymbols) {
    const symbol = raw.trim().toUpperCase();
    if (symbol && symbol !== next) set.add(symbol);
  }
  return [...set];
}

/**
 * Choose an instrument row whose feed should be copied onto the new Symbol.
 * Returns null when the target already has a listing, or no source has one.
 */
export function pickInstrumentFeedSourceForRename(input: {
  targetSymbol: string;
  target: BulkInstrumentFeedRef | null;
  sources: BulkInstrumentFeedRef[];
}): BulkInstrumentFeedRef | null {
  if (hasUsablePricingTicker(input.target?.pricingTicker)) {
    const silentUnverified =
      listingLooksLikeSilentNicknameDefault(
        input.target?.pricingTicker ?? "",
        input.targetSymbol,
      ) && !input.target?.quoteVerifiedAt;
    if (!silentUnverified) return null;
  }

  const targetKey = input.targetSymbol.trim().toUpperCase();
  const candidates = input.sources.filter(
    (row) =>
      row.symbol.trim().toUpperCase() !== targetKey &&
      hasUsablePricingTicker(row.pricingTicker),
  );
  if (candidates.length === 0) return null;

  const ranked = [...candidates].sort((a, b) => {
    const aVerified = a.quoteVerifiedAt ? 1 : 0;
    const bVerified = b.quoteVerifiedAt ? 1 : 0;
    if (bVerified !== aVerified) return bVerified - aVerified;
    return b.pricingTicker.trim().length - a.pricingTicker.trim().length;
  });
  return ranked[0] ?? null;
}
