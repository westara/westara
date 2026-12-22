/** Client-safe price_cache / price_history lookup helpers — no database imports. */

import { normalizeAssetClass } from "@/lib/captain/core/asset-class-shared";

export type PriceInstrumentRef = {
  symbol: string;
  assetClass: string;
  pricingTicker?: string | null;
};

export function priceFeedCacheKey(symbol: string, assetClass: string): string {
  return `${symbol}:${assetClass}`;
}

/** Legacy pre-0031 rows used asset_class=crypto; reads normalize to bitcoin. */
function bitcoinCacheKeyAliases(symbol: string, assetClass: string): string[] {
  const normalized = normalizeAssetClass(assetClass);
  if (normalized !== "bitcoin") return [];
  return [priceFeedCacheKey(symbol, "crypto")];
}

function mapLookupKeys(symbol: string, assetClass: string): string[] {
  const keys = [priceFeedCacheKey(symbol, assetClass)];
  for (const alias of bitcoinCacheKeyAliases(symbol, assetClass)) {
    if (!keys.includes(alias)) keys.push(alias);
  }
  return keys;
}

/** Symbols to query in global price tables (display symbol + feed ticker when they differ). */
export function priceFeedLookupSymbols(ref: PriceInstrumentRef): string[] {
  const symbol = ref.symbol.trim();
  const ticker = ref.pricingTicker?.trim();
  if (ticker && ticker.toUpperCase() !== symbol.toUpperCase()) {
    return [symbol, ticker];
  }
  return [symbol];
}

/** Collect unique lookup symbols for a batch of instruments. */
export function uniquePriceFeedLookupSymbols(
  refs: Iterable<PriceInstrumentRef>,
): string[] {
  return [...new Set([...refs].flatMap((ref) => priceFeedLookupSymbols(ref)))];
}

/** Resolve a map value keyed by symbol:assetClass, falling back to pricingTicker. */
export function resolvePriceFeedMapValue<T>(
  map: ReadonlyMap<string, T> | Map<string, T>,
  ref: PriceInstrumentRef,
): T | undefined {
  for (const key of mapLookupKeys(ref.symbol, ref.assetClass)) {
    const value = map.get(key);
    if (value !== undefined) return value as T;
  }

  const ticker = ref.pricingTicker?.trim();
  if (ticker && ticker.toUpperCase() !== ref.symbol.trim().toUpperCase()) {
    for (const key of mapLookupKeys(ticker, ref.assetClass)) {
      const value = map.get(key);
      if (value !== undefined) return value as T;
    }
  }

  return undefined;
}

/**
 * Holding mark lookup: try the book class first, then the instrument listing
 * market. A Frankfurt save writes cache as `eu_equity:XFRA:9WY` while the
 * holding may still be `us_equity` until class sync — both must hit.
 *
 * When the household set a listing that differs from the book symbol, only the
 * listing row is read (never the book-symbol row): shared rows are keyed by the
 * ticker they were fetched for, so the book row may be another company's quote
 * (TOI oncology vs Topicus 60D.F), and a household's listing must only change
 * which row that household reads, never what another household's row holds.
 */
export function resolveHoldingPriceCache<T>(
  map: ReadonlyMap<string, T> | Map<string, T>,
  holding: PriceInstrumentRef,
  listing?: { assetClass?: string; pricingTicker?: string | null } | null,
): T | undefined {
  const ticker = listing?.pricingTicker ?? holding.pricingTicker ?? null;
  const listingClass = listing?.assetClass?.trim();
  const classes = [holding.assetClass];
  if (listingClass && listingClass !== holding.assetClass) {
    classes.push(listingClass);
  }
  const lookupSymbol = listingDiffersFromHoldingSymbol({
    symbol: holding.symbol,
    assetClass: holding.assetClass,
    pricingTicker: ticker,
  })
    ? (ticker?.trim() ?? holding.symbol)
    : holding.symbol;
  for (const assetClass of classes) {
    for (const key of mapLookupKeys(lookupSymbol, assetClass)) {
      const value = map.get(key);
      if (value !== undefined) return value as T;
    }
  }
  return undefined;
}

/** Provider API symbol — prefer configured pricing ticker over display symbol. */
export function resolveHistoryFetchSymbol(ref: PriceInstrumentRef): string {
  const ticker = ref.pricingTicker?.trim();
  return ticker || ref.symbol.trim();
}

function tickerEqualsBookSymbol(
  ticker: string | null,
  bookSymbol: string,
): boolean {
  return Boolean(ticker && ticker.toUpperCase() === bookSymbol.toUpperCase());
}

/**
 * Merge query listing + stored listing.
 * A just-saved venue (query is a different listing) wins before refetch.
 * A stale query that is only the book nickname must not override a stored
 * listing (old tab sending TOI while the instrument is already 60D.F).
 */
export function resolveHistoryInstrumentRef(input: {
  symbol: string;
  assetClass: string;
  queryPricingTicker?: string | null;
  storedPricingTicker?: string | null;
}): PriceInstrumentRef {
  const symbol = input.symbol.trim();
  const query = input.queryPricingTicker?.trim() || null;
  const stored = input.storedPricingTicker?.trim() || null;
  const storedIsListing = Boolean(
    stored && !tickerEqualsBookSymbol(stored, symbol),
  );
  const queryIsBook = tickerEqualsBookSymbol(query, symbol);
  return {
    symbol,
    assetClass: input.assetClass,
    pricingTicker: storedIsListing && queryIsBook ? stored : query || stored,
  };
}

/**
 * True when the Price listing is a different instrument key than the book
 * symbol (TOI book vs 60D.F Frankfurt — never the same Yahoo series).
 */
export function listingDiffersFromHoldingSymbol(
  ref: PriceInstrumentRef,
): boolean {
  const symbol = ref.symbol.trim().toUpperCase();
  const ticker = ref.pricingTicker?.trim().toUpperCase();
  return Boolean(symbol && ticker && ticker !== symbol);
}

/**
 * `price_history.symbol` for writes. When the listing differs, store under
 * the listing ticker so a later live quote cannot splice onto a wrong
 * same-ticker company (NASDAQ TOI oncology vs Topicus).
 */
export function priceHistoryStorageSymbol(ref: PriceInstrumentRef): string {
  if (listingDiffersFromHoldingSymbol(ref)) {
    return ref.pricingTicker?.trim() ?? ref.symbol.trim();
  }
  return ref.symbol.trim();
}

/**
 * Symbols to read from `price_history`. Listing-only when it differs —
 * never fall back to the book symbol (that bucket may be a different firm).
 */
export function priceHistoryLookupSymbols(ref: PriceInstrumentRef): string[] {
  return [priceHistoryStorageSymbol(ref)];
}

export function uniquePriceHistoryLookupSymbols(
  refs: Iterable<PriceInstrumentRef>,
): string[] {
  return [...new Set([...refs].map((ref) => priceHistoryStorageSymbol(ref)))];
}

/**
 * True when any instrument still stores history under the book nickname.
 * A global purge of that key would wipe a neighbor who has no separate listing.
 */
export function priceHistoryBookKeyStillInUse(
  rows: Iterable<PriceInstrumentRef>,
  bookSymbol: string,
  assetClass: string,
): boolean {
  const book = bookSymbol.trim().toUpperCase();
  if (!book) return false;
  for (const row of rows) {
    if (row.symbol.trim().toUpperCase() !== book) continue;
    if (row.assetClass !== assetClass) continue;
    if (!listingDiffersFromHoldingSymbol(row)) return true;
  }
  return false;
}

/** Do not re-hit Yahoo when a short listing tape is already caught up. */
export const PRICE_HISTORY_FRESH_BAR_MAX_AGE_DAYS = 3;

export function shouldSkipHistoryBackfill(input: {
  existingDays: number;
  lastBarDate: string | null;
  today: string;
  targetDays: number;
  minUsefulDays: number;
  freshBarMaxAgeDays?: number;
}): boolean {
  if (input.existingDays >= input.targetDays) return true;
  if (input.existingDays < input.minUsefulDays) return false;
  if (!input.lastBarDate) return false;
  const last = Date.parse(`${input.lastBarDate}T00:00:00Z`);
  const today = Date.parse(`${input.today}T00:00:00Z`);
  if (!Number.isFinite(last) || !Number.isFinite(today)) return false;
  const ageDays = (today - last) / 86_400_000;
  const maxAge =
    input.freshBarMaxAgeDays ?? PRICE_HISTORY_FRESH_BAR_MAX_AGE_DAYS;
  return ageDays >= 0 && ageDays <= maxAge;
}

/** Adjacent close ratio above this is treated as a glued-together series. */
export const PRICE_HISTORY_SERIES_BREAK_RATIO = 4;

/**
 * Keep the newest contiguous regime. A 13× one-day cliff (wrong-company
 * backfill + live listing quote) drops the pre-break oncology tape.
 */
export function dropPreBreakPriceHistory<T extends { close: number }>(
  bars: readonly T[],
  options?: { maxAdjacentRatio?: number; assetClass?: string },
): T[] {
  if (normalizeAssetClass(options?.assetClass ?? "") === "bitcoin") {
    return [...bars];
  }
  if (bars.length < 2) return [...bars];
  const maxAdjacentRatio =
    options?.maxAdjacentRatio ?? PRICE_HISTORY_SERIES_BREAK_RATIO;
  let start = 0;
  for (let i = 1; i < bars.length; i++) {
    const prev = bars[i - 1]?.close ?? 0;
    const next = bars[i]?.close ?? 0;
    if (prev <= 0 || next <= 0) continue;
    const ratio = next > prev ? next / prev : prev / next;
    if (ratio > maxAdjacentRatio) start = i;
  }
  return bars.slice(start);
}

/** First→last return on the healed tape. Null when a splice left one bar. */
export function periodReturnFromPriceHistory(
  bars: readonly { close: number }[],
): number | null {
  const healed = dropPreBreakPriceHistory(bars);
  if (healed.length < 2) return null;
  const first = healed[0]?.close ?? 0;
  const last = healed[healed.length - 1]?.close ?? 0;
  if (first <= 0 || last <= 0) return null;
  return (last - first) / first;
}

/** Pick listing history when it differs; never the book-symbol bucket. */
export function resolvePriceHistorySeries<T = number>(
  buckets: ReadonlyMap<string, T[]>,
  ref: PriceInstrumentRef,
): T[] {
  for (const symbol of priceHistoryLookupSymbols(ref)) {
    for (const key of mapLookupKeys(symbol, ref.assetClass)) {
      const series = buckets.get(key);
      if (series?.length) return series;
    }
  }

  return [];
}
