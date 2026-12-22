/**
 * Convert a global `price_cache` row (EUR) into a holding's own currency.
 * Pure — no DB / server-only imports.
 *
 * Every rate must come from the FX map. A missing rate means "no mark"
 * (the holding keeps its last good native mark, shown as stale) — never 1.
 */

function upper(code: string | null | undefined): string {
  return (code ?? "").trim().toUpperCase();
}

/**
 * Currencies the apply step must request from FX: every holding currency plus
 * every cache-row currency (the cache is EUR). Without the cache currency, a
 * non-EUR base user with no EUR holding would read EUR prices as base.
 */
export function priceApplyFxCurrencies(
  holdingCurrencies: readonly string[],
  cacheCurrencies: readonly string[],
): string[] {
  const out = new Set<string>();
  for (const code of [...holdingCurrencies, ...cacheCurrencies]) {
    const c = upper(code);
    if (c) out.add(c);
  }
  return [...out];
}

function rateToBase(
  currency: string,
  base: string,
  fxToBase: ReadonlyMap<string, number>,
): number | null {
  if (currency === base) return 1;
  const rate = fxToBase.get(currency);
  return rate != null && Number.isFinite(rate) && rate > 0 ? rate : null;
}

/**
 * Cache price → holding-currency price.
 * `fxToBase` = base units per 1 unit of each currency.
 * Returns null when the price or either rate is missing.
 */
export function nativePriceFromCacheRow(input: {
  price: number | null;
  cacheCurrency: string;
  holdingCurrency: string;
  baseCurrency: string;
  fxToBase: ReadonlyMap<string, number>;
}): number | null {
  const price = input.price;
  if (price == null || !Number.isFinite(price) || price <= 0) return null;
  const base = upper(input.baseCurrency);
  const cacheCcy = upper(input.cacheCurrency) || base;
  const holdingCcy = upper(input.holdingCurrency) || base;
  if (cacheCcy === holdingCcy) return price;

  const cacheToBase = rateToBase(cacheCcy, base, input.fxToBase);
  const holdingToBase = rateToBase(holdingCcy, base, input.fxToBase);
  if (cacheToBase == null || holdingToBase == null) return null;
  const native = (price * cacheToBase) / holdingToBase;
  return Number.isFinite(native) && native > 0 ? native : null;
}

/**
 * Close to append to the shared `price_history` (EUR, no user column).
 * Only the EUR cache mark that was actually applied this run — never a
 * user-base price (USD/CHF/BTC) and never a stale fallback mark.
 */
export function eurCloseForPriceHistory(input: {
  cachePrice: number | null;
  cacheCurrency: string | null | undefined;
  markApplied: boolean;
}): number | null {
  if (!input.markApplied) return null;
  if (upper(input.cacheCurrency) !== "EUR") return null;
  const p = input.cachePrice;
  return p != null && Number.isFinite(p) && p > 0 ? p : null;
}
