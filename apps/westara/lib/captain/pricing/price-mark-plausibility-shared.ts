/**
 * Guard against accepting wildly wrong marks (wrong company, currency mix-up).
 * Pure — no DB / server-only imports.
 *
 * Callers must compare prices in **one unit**:
 * - price_cache writes: portfolio base (EUR) for next, prior cache, and avg cost
 * - holdings apply: holding-native for cache mark, lastPriceNative, and avgCost
 */

/**
 * Reject marks outside this ratio band vs trusted references (cost or last good).
 * ~10× catches wrong-company collisions (e.g. Topicus ~€63 vs Oncology TOI ~€4)
 * while allowing normal drawdowns/rallies and dual-listing FX noise.
 */
export const PRICE_MARK_MAX_RATIO = 10;

function isPositiveFinite(value: number | null | undefined): value is number {
  return value != null && Number.isFinite(value) && value > 0;
}

function withinRatio(next: number, ref: number, maxRatio: number): boolean {
  const ratio = next / ref;
  return ratio <= maxRatio && ratio >= 1 / maxRatio;
}

/**
 * Convert a holding-currency amount to portfolio base using
 * `fxRateToBase` = base units per 1 holding unit (1 when same currency).
 */
export function amountToBase(
  amount: number | null | undefined,
  fxRateToBase: number,
): number | null {
  if (!isPositiveFinite(amount)) return null;
  const rate =
    Number.isFinite(fxRateToBase) && fxRateToBase > 0 ? fxRateToBase : 1;
  const converted = amount * rate;
  return isPositiveFinite(converted) ? converted : null;
}

/**
 * Convert avg cost to portfolio base for cache-write guards.
 * Returns null when FX is missing/untrusted for a non-base currency so we
 * never treat native USD/JPY as if it were already EUR (identity rate 1).
 */
export function avgCostBaseForCacheGuard(input: {
  avgCostNative: number | null | undefined;
  holdingCurrency: string;
  baseCurrency: string;
  /** Base units per 1 holding unit; omit or null when FX is unknown. */
  fxRateToBase: number | null | undefined;
  /** False when FX layer returned source "missing" (identity placeholder). */
  fxTrusted?: boolean;
}): number | null {
  if (!isPositiveFinite(input.avgCostNative)) return null;
  const holding = input.holdingCurrency.trim().toUpperCase();
  const base = input.baseCurrency.trim().toUpperCase() || "EUR";
  if (!holding || holding === base) {
    return input.avgCostNative;
  }
  if (input.fxTrusted === false) return null;
  if (
    input.fxRateToBase == null ||
    !Number.isFinite(input.fxRateToBase) ||
    input.fxRateToBase <= 0
  ) {
    return null;
  }
  return amountToBase(input.avgCostNative, input.fxRateToBase);
}

/**
 * True when nextPrice should not be written.
 * All inputs must already be in the **same currency unit**.
 *
 * Semantics: if any trusted reference exists, accept when **at least one**
 * reference is within band (recovery from a bad prior mark when avg cost still
 * looks right). Reject only when every reference is outside the band.
 */
export function isPriceMarkImplausible(input: {
  nextPrice: number;
  /** Prior mark in the same unit as nextPrice. */
  previousPrice?: number | null;
  /** Book avg cost in the same unit as nextPrice. */
  avgCost?: number | null;
  maxRatio?: number;
}): boolean {
  const next = input.nextPrice;
  if (!Number.isFinite(next) || next <= 0) return true;

  const maxRatio = input.maxRatio ?? PRICE_MARK_MAX_RATIO;
  const refs = [input.previousPrice, input.avgCost].filter(isPositiveFinite);

  if (!refs.length) return false;

  return !refs.some((ref) => withinRatio(next, ref, maxRatio));
}

/**
 * Whether a cached mark is safe to apply onto a holding.
 * Prefer **holding-native** units for all three inputs so USD/JPY books
 * are not compared against EUR lastPrice by accident.
 */
export function shouldRejectCachedMarkForHolding(input: {
  /** Cache converted into holding currency. */
  cachedPriceNative: number | null | undefined;
  /** holdings.last_price_native when available. */
  storedLastPriceNative?: number | null;
  /** holdings.avg_cost (book is per-share in holding currency). */
  avgCostNative?: number | null;
  maxRatio?: number;
}): boolean {
  if (!isPositiveFinite(input.cachedPriceNative)) return false;
  return isPriceMarkImplausible({
    nextPrice: input.cachedPriceNative,
    previousPrice: input.storedLastPriceNative,
    avgCost: input.avgCostNative,
    maxRatio: input.maxRatio,
  });
}

/**
 * Guard for writing global price_cache (always portfolio base / EUR).
 * Pass avg cost already converted to base via {@link amountToBase}.
 */
export function shouldRejectPriceCacheWrite(input: {
  nextPriceBase: number;
  previousPriceBase?: number | null;
  avgCostBase?: number | null;
  maxRatio?: number;
}): boolean {
  return isPriceMarkImplausible({
    nextPrice: input.nextPriceBase,
    previousPrice: input.previousPriceBase,
    avgCost: input.avgCostBase,
    maxRatio: input.maxRatio,
  });
}
