import { shouldRejectPriceCacheWrite } from "@/lib/captain/pricing/price-mark-plausibility-shared";

/**
 * Global price_cache source labels — client-safe constants.
 * E2E quote stubs must never pollute shared SaaS/prod cache tables.
 */

/** Written only under E2E_SKIP_RATE_LIMITS via quote-probe stubs. */
export const PRICE_CACHE_E2E_SOURCE = "e2e_stub" as const;

export function isPriceCacheE2eStub(
  source: string | null | undefined,
): boolean {
  return (source ?? "").trim().toLowerCase() === PRICE_CACHE_E2E_SOURCE;
}

/*
 * Versioned Yahoo source. Before the real-FX fix, Yahoo rows were written as
 * `yfinance` with hard-coded factors (GBp ×100, JPY/SEK/NOK as USD …), some
 * >10× wrong. Those legacy rows must not act as the jump-guard reference, or
 * the 10× guard keeps the wrong price and rejects the corrected quote. Rows
 * written after the fix use `yfinance_fx` and keep the full guard.
 */

/** Source for Yahoo quotes converted with fx-service rates. */
export const YAHOO_FX_CACHE_SOURCE = "yfinance_fx";

/**
 * True when this EUR quote was converted with the static USD/EUR fallback.
 * A Yahoo quote in a currency other than USD used that currency's own rate.
 * Polygon, Alpha Vantage, and Finnhub's US path multiply by the USD rate.
 * A Finnhub quote in any other printed currency used that currency's own rate.
 */
export function quoteUsedFallbackUsdRate(
  quote: { source?: string | null; nativeCurrency?: string | null },
  usdEurIsFallback: boolean,
): boolean {
  if (!usdEurIsFallback) return false;
  if (
    quote.source === YAHOO_FX_CACHE_SOURCE &&
    (quote.nativeCurrency ?? "USD").toUpperCase() !== "USD"
  ) {
    return false;
  }
  if (quote.source === "finnhub") {
    const native = (quote.nativeCurrency ?? "").toUpperCase();
    if (native && native !== "USD") return false;
  }
  return true;
}

/** Pre-fix Yahoo source (hard-coded FX factors) — untrusted as a reference. */
export const LEGACY_YAHOO_CACHE_SOURCE = "yfinance";

export function isLegacyYahooCacheSource(
  source: string | null | undefined,
): boolean {
  return (source ?? "").trim() === LEGACY_YAHOO_CACHE_SOURCE;
}

/**
 * Previous cache price to use as the 10× jump-guard reference, or null when
 * the row is missing, unparsable, or a legacy Yahoo row (then the corrected
 * quote overwrites it; the avg-cost reference still applies when present).
 */
export function trustedPreviousCachePrice(
  row: { price: unknown; source: string | null | undefined } | null | undefined,
): number | null {
  if (!row) return null;
  if (isLegacyYahooCacheSource(row.source)) return null;
  const n = typeof row.price === "number" ? row.price : Number(row.price);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Stock-quote write decision for the global cache:
 * - `write`: store the new quote;
 * - `reject`: the new quote fails the 10× guard against a trusted reference
 *   (prior non-legacy cache price and/or avg cost in EUR).
 * Legacy `yfinance` rows are never the reference, so a corrected quote
 * replaces a >10× wrong pre-fix row; new-vs-new keeps the full guard.
 */
export function decidePriceCacheWrite(input: {
  nextPriceEur: number;
  existing:
    | { price: unknown; source: string | null | undefined }
    | null
    | undefined;
  avgCostEur?: number | null;
}): { action: "write" | "reject"; previousPriceEur: number | null } {
  const previousPriceEur = trustedPreviousCachePrice(input.existing);
  const reject = shouldRejectPriceCacheWrite({
    nextPriceBase: input.nextPriceEur,
    previousPriceBase: previousPriceEur,
    avgCostBase: input.avgCostEur ?? null,
  });
  return { action: reject ? "reject" : "write", previousPriceEur };
}
