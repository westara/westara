/**
 * Price listing commit — client-safe contracts.
 *
 * Flow (Find listing → Test live quote → Save):
 * 1. Picking a search result auto-runs Test live quote. Edits bump the
 *    in-flight generation so a stale test cannot re-verify the form.
 * 2. The sheet probe is what the captain already verified.
 * 3. Server re-probes only to seed the **global** price_cache (shared across
 *    tenants — never write a client-supplied mark there).
 * 4. Tenant stamp is a **fallback**: probe miss, or apply left this symbol
 *    unmarked. It must not overwrite a successful apply.
 * 5. Position PATCH may rebuild after upsert. Follow-up apply/stamp is
 *    `listingCommitFollowUpAfterUpsert` — never re-apply a leftover
 *    nickname cache on top of a probe-miss stamp.
 * 6. Callers must expire fleet/bridge/bar tags after commit (read-your-writes).
 * 7. When the listing key changes (TOI book vs 60D.F), drop the book-symbol
 *    price_history tape and reseed the listing — same commit, not a later refresh.
 */

import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import { resolveSharedCoingeckoId } from "@/lib/captain/pricing/crypto-pricing-route-shared";
import { pricingTickersEquivalent } from "@/lib/captain/pricing/instrument-eu-ticker-shared";
import { normalizePricingTicker } from "@/lib/captain/pricing/instrument-identity-shared";
import { isPriceCacheE2eStub } from "@/lib/captain/pricing/price-cache-source-shared";
import { priceHistoryStorageSymbol } from "@/lib/captain/pricing/price-lookup-shared";
import {
  isConcretePricingListing,
  isResolvedTickerCompatibleWithPricing,
} from "@/lib/captain/pricing/pricing-ticker-shared";

export type VerifiedInstrumentQuote = {
  priceEur: number;
  source: string;
  changePct: number | null;
  resolvedTicker: string | null;
  nativeCurrency: string | null;
  priceNative: number | null;
};

/** Optimistic Fleet overlay after a verified save (no DB). */
export type SavedInstrumentMark = {
  lastPrice: number;
  lastPriceNative: number | null;
  nativeCurrency?: string | null;
  priceUpdatedAt: string;
};

function finitePositive(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n;
}

function optionalFiniteNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function optionalTrimmed(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  return trimmed;
}

/** Parse a UI / API verified-quote payload. Null when it cannot be a mark. */
export function parseVerifiedInstrumentQuote(
  input: unknown,
): VerifiedInstrumentQuote | null {
  if (!input || typeof input !== "object") return null;
  const rec = input as Record<string, unknown>;
  const priceEur = finitePositive(rec.priceEur);
  const source = optionalTrimmed(rec.source, 48);
  if (priceEur == null || !source) return null;

  const priceNative = finitePositive(rec.priceNative);
  const changePct = optionalFiniteNumber(rec.changePct);
  const resolvedTicker = optionalTrimmed(rec.resolvedTicker, 48);
  const nativeCurrency = optionalTrimmed(rec.nativeCurrency, 8);

  return {
    priceEur,
    source,
    changePct,
    resolvedTicker: resolvedTicker
      ? normalizePricingTicker(resolvedTicker)
      : null,
    nativeCurrency: nativeCurrency ? nativeCurrency.toUpperCase() : null,
    priceNative,
  };
}

/**
 * Symbols to write/read on global price_cache for this instrument.
 * Captain nickname first; Price listing second when it differs.
 */
export function priceCacheSymbolsForInstrument(input: {
  symbol: string;
  pricingTicker: string;
}): string[] {
  const symbol = normalizePricingTicker(input.symbol);
  const ticker = normalizePricingTicker(input.pricingTicker);
  if (!symbol) return ticker ? [ticker] : [];
  if (!ticker || ticker === symbol) return [symbol];
  return [symbol, ticker];
}

/** Coin instrument for the save-time probe (same rule as the quote probe). */
export function isCoinInstrumentForPricing(
  assetClass: string,
  symbol: string,
): boolean {
  return assetClass === "bitcoin" || isBtcSymbol(symbol);
}

/**
 * Shared keys an instrument save may write, decided by the server only:
 * - coin: the `symbol` (and listing) keys whose allowlist id equals the id the
 *   probe used; a household's own id that is not the allowlist id → none;
 * - stock: only the listing key, and only when the listing is a concrete
 *   ticker and the vendor resolved that same local symbol. Never the book
 *   symbol when the listing differs (that key is another instrument's row).
 */
export function sharedSeedKeysForInstrument(input: {
  symbol: string;
  assetClass: string;
  pricingTicker: string;
  /** Allowlist id the probe used (coins), or null for a household id. */
  sharedCoingeckoId: string | null;
  resolvedTicker: string | null | undefined;
}): string[] {
  if (isCoinInstrumentForPricing(input.assetClass, input.symbol)) {
    if (!input.sharedCoingeckoId) return [];
    return priceCacheSymbolsForInstrument({
      symbol: input.symbol,
      pricingTicker: input.pricingTicker,
    }).filter(
      (key) => resolveSharedCoingeckoId(key) === input.sharedCoingeckoId,
    );
  }
  const ticker = normalizePricingTicker(input.pricingTicker);
  const resolved = input.resolvedTicker?.trim();
  if (!ticker || !resolved) return [];
  if (!isConcretePricingListing(ticker)) return [];
  if (!isResolvedTickerCompatibleWithPricing(ticker, resolved)) return [];
  return [ticker];
}

/** Global cache is shared — never seed it from a client or E2E stub mark. */
export function verifiedQuoteMaySeedGlobalCache(
  quote: VerifiedInstrumentQuote,
): boolean {
  return !isPriceCacheE2eStub(quote.source);
}

/**
 * Tenant stamp after save.
 * Probe miss → always stamp (old lastPrice belongs to the previous listing).
 * Probe wrote cache → only fill holdings apply left unmarked.
 */
export function shouldStampHoldingAfterCommit(input: {
  probeSeededGlobalCache: boolean;
  holdingLastPrice: number | null | undefined;
}): boolean {
  if (!input.probeSeededGlobalCache) return true;
  return (
    input.holdingLastPrice == null ||
    !Number.isFinite(input.holdingLastPrice) ||
    input.holdingLastPrice <= 0
  );
}

/**
 * True when save must drop the book-symbol tape and backfill the listing.
 * Same nickname + new venue is a different vendor series.
 */
export function shouldRekeyPriceHistoryOnListingChange(input: {
  symbol: string;
  assetClass: string;
  previousPricingTicker?: string | null;
  nextPricingTicker?: string | null;
}): boolean {
  const previousKey = priceHistoryStorageSymbol({
    symbol: input.symbol,
    assetClass: input.assetClass,
    pricingTicker: input.previousPricingTicker,
  });
  const nextKey = priceHistoryStorageSymbol({
    symbol: input.symbol,
    assetClass: input.assetClass,
    pricingTicker: input.nextPricingTicker,
  });
  return previousKey.toUpperCase() !== nextKey.toUpperCase();
}

/**
 * Position PATCH follow-up after upsertUserInstrumentInDb.
 * Upsert already applied cache and stamped. A second apply can restore a
 * leftover nickname price_cache row after a probe-miss stamp. Re-apply only
 * when rebuild dropped marks; stamp uses the same probe gate as upsert.
 */
export function listingCommitFollowUpAfterUpsert(input: {
  upsertAlreadyApplied: boolean;
  rebuiltHolding: boolean;
  probeSeededGlobalCache: boolean;
}): {
  applyCachedPrices: boolean;
  stampOnlyUnmarked: boolean;
} {
  return {
    applyCachedPrices: !input.upsertAlreadyApplied || input.rebuiltHolding,
    stampOnlyUnmarked: input.probeSeededGlobalCache,
  };
}

/**
 * Holding-currency native from a verified quote.
 * Use priceNative only when nativeCurrency matches the book; otherwise
 * convert priceEur (portfolio base) through fxRateToBase.
 */
export function holdingNativeFromVerifiedQuote(input: {
  quote: VerifiedInstrumentQuote;
  holdingCurrency: string;
  fxRateToBase: number;
}): number {
  const holding = input.holdingCurrency.trim().toUpperCase() || "EUR";
  const quoteCcy = input.quote.nativeCurrency?.trim().toUpperCase() ?? "";
  const fx = input.fxRateToBase > 0 ? input.fxRateToBase : 1;
  if (
    quoteCcy &&
    quoteCcy === holding &&
    input.quote.priceNative != null &&
    input.quote.priceNative > 0
  ) {
    return input.quote.priceNative;
  }
  return input.quote.priceEur / fx;
}

/** Overlay native: never keep the previous listing’s units. */
export function overlayLastPriceNative(input: {
  stampedPrice: number;
  markNative: number | null | undefined;
  markCurrency: string | null | undefined;
  holdingCurrency: string;
}): number {
  const holding = input.holdingCurrency.trim().toUpperCase() || "EUR";
  const markCcy = input.markCurrency?.trim().toUpperCase() ?? "";
  if (
    input.markNative != null &&
    input.markNative > 0 &&
    (!markCcy || markCcy === holding)
  ) {
    return input.markNative;
  }
  return input.stampedPrice;
}

/** In-flight quote test still matches the listing the captain is editing. */
export function quoteTestStillAppliesToListing(
  testedTicker: string,
  currentTicker: string,
): boolean {
  return pricingTickersEquivalent(testedTicker, currentTicker);
}

/** Fleet overlay mark from a verified sheet quote (EUR lastPrice). */
export function savedInstrumentMarkFromQuote(
  quote: VerifiedInstrumentQuote,
  now: Date = new Date(),
): SavedInstrumentMark {
  return {
    lastPrice: quote.priceEur,
    lastPriceNative: quote.priceNative,
    nativeCurrency: quote.nativeCurrency,
    priceUpdatedAt: now.toISOString(),
  };
}
