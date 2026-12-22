/** Client-safe FX types and helpers. */

export const SUPPORTED_CURRENCIES = [
  "EUR",
  "USD",
  "CAD",
  "GBP",
  "CHF",
  "BTC",
] as const;

export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export const DEFAULT_PORTFOLIO_BASE = "EUR" as const;

export const FX_STALE_MS = 6 * 60 * 60 * 1000;
export const FX_MEMORY_TTL_MS = 5 * 60 * 1000;

export type FxRateQuote = {
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  asOfDate: string;
  source: string;
  fetchedAt: string;
  stale?: boolean;
};

export function normalizeCurrencyCode(code: string): string {
  return code.trim().toUpperCase();
}

/** A stored rate this many days before the requested date is flagged stale. */
export const FX_DB_MAX_GAP_DAYS = 10;
/** Static env fallbacks only stand in for rates this close to today. */
export const FX_STATIC_FALLBACK_MAX_AGE_DAYS = 7;

export const FX_RATE_MISSING_CODE = "FX_RATE_MISSING";

/** No usable rate for a trade date. Callers must not book the row at 1:1. */
export class FxRateMissingError extends Error {
  readonly code = FX_RATE_MISSING_CODE;
  readonly fromCurrency: string;
  readonly toCurrency: string;
  readonly asOfDate: string;

  constructor(fromCurrency: string, toCurrency: string, asOfDate: string) {
    super(FX_RATE_MISSING_CODE);
    this.name = "FxRateMissingError";
    this.fromCurrency = fromCurrency;
    this.toCurrency = toCurrency;
    this.asOfDate = asOfDate;
  }
}

export function isFxRateMissingError(err: unknown): err is FxRateMissingError {
  return (
    err instanceof FxRateMissingError ||
    (err instanceof Error && err.message === FX_RATE_MISSING_CODE)
  );
}

function isoDayNumber(isoDate: string): number | null {
  const ms = Date.parse(`${isoDate.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.floor(ms / 86_400_000) : null;
}

/** Whole days from `earlier` to `later` (ISO dates). Null when unparseable. */
export function isoDaysBetween(earlier: string, later: string): number | null {
  const a = isoDayNumber(earlier);
  const b = isoDayNumber(later);
  if (a == null || b == null) return null;
  return b - a;
}

/** Stored rate is too far before the requested date to trust as that day's rate. */
export function fxDbRateTooOld(
  rowAsOfDate: string,
  targetDate: string,
  maxGapDays: number = FX_DB_MAX_GAP_DAYS,
): boolean {
  const gap = isoDaysBetween(rowAsOfDate, targetDate);
  return gap == null || gap > maxGapDays;
}

/**
 * Static env rates are rough spot values. BTC moves too far for them to stand
 * in for an old trade date; fiat keeps the (stale-flagged) fallback.
 */
export function fxStaticFallbackAllowed(
  from: string,
  to: string,
  targetDate: string,
  todayIso: string,
  maxAgeDays: number = FX_STATIC_FALLBACK_MAX_AGE_DAYS,
): boolean {
  const f = normalizeCurrencyCode(from);
  const t = normalizeCurrencyCode(to);
  if (f !== "BTC" && t !== "BTC") return true;
  const age = isoDaysBetween(targetDate, todayIso);
  return age != null && Math.abs(age) <= maxAgeDays;
}

/** Map key for prefetched historical rates. */
export function historicalFxKey(
  from: string,
  to: string,
  date: string,
): string {
  return `${normalizeCurrencyCode(from)}:${normalizeCurrencyCode(to)}:${date.slice(0, 10)}`;
}

/** Convert amount from `from` to `to` using direct rate (to per 1 from). */
export function convertAmount(amount: number, rate: number): number {
  if (!Number.isFinite(amount) || !Number.isFinite(rate)) return 0;
  return amount * rate;
}

/**
 * True when both codes are present and not the same portfolio currency.
 * Missing codes are not "foreign" — callers keep their previous fallback.
 */
export function portfolioCurrenciesDiffer(
  nativeCurrency: string | null | undefined,
  baseCurrency: string | null | undefined,
): boolean {
  const native = normalizeCurrencyCode(nativeCurrency ?? "");
  const base = normalizeCurrencyCode(baseCurrency ?? "");
  if (!native || !base) return false;
  return native !== base;
}

/**
 * Amount in `baseCurrency`, or null when the rate is missing or not positive.
 * A missing quote is never 1. Identity (same currency) does not need a rate.
 */
export function amountInBaseCurrency(
  amount: number | null | undefined,
  currency: string | null | undefined,
  baseCurrency: string,
  rates: ReadonlyMap<string, number>,
): number | null {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return null;
  // Zero is zero in every currency. A missing rate must not turn a paid-off
  // balance into "unknown".
  if (amount === 0) return 0;
  const base = normalizeCurrencyCode(baseCurrency);
  const code = normalizeCurrencyCode(currency ?? "") || base;
  if (code === base) return amount;
  const rate = rates.get(code);
  if (rate == null || !Number.isFinite(rate) || rate <= 0) return null;
  return amount * rate;
}

/**
 * Triangulate via EUR hub when a direct pair is unavailable.
 * ratesToEur: map of currency code → how many EUR per 1 unit of that currency.
 */
export function triangulateRate(
  from: string,
  to: string,
  ratesToEur: Map<string, number>,
): number | null {
  const f = normalizeCurrencyCode(from);
  const t = normalizeCurrencyCode(to);
  if (f === t) return 1;

  const fromToEur = f === "EUR" ? 1 : ratesToEur.get(f);
  const toToEur = t === "EUR" ? 1 : ratesToEur.get(t);
  if (fromToEur == null || toToEur == null || toToEur <= 0) return null;

  // 1 FROM = fromToEur EUR; 1 TO = toToEur EUR → 1 FROM = fromToEur/toToEur TO
  return fromToEur / toToEur;
}

export function defaultCurrencyForAssetClass(
  assetClass: string,
  accountNativeCurrency: string = DEFAULT_PORTFOLIO_BASE,
): string {
  switch (assetClass) {
    case "us_equity":
      return "USD";
    case "eu_equity":
    case "etf":
      return "EUR";
    case "bitcoin":
      return DEFAULT_PORTFOLIO_BASE;
    case "cash":
      return (
        normalizeCurrencyCode(accountNativeCurrency) || DEFAULT_PORTFOLIO_BASE
      );
    default:
      return DEFAULT_PORTFOLIO_BASE;
  }
}

/** FX source label for static env fallback rates: never real FX, never persisted. */
export const FX_FALLBACK_SOURCE = "fallback";

/**
 * FX source label for the ECB euro reference rate: a daily statistic, never a
 * live tick. Shown with its observation date, never persisted, never booked.
 */
export const ECB_REFERENCE_SOURCE = "ecb_reference";

export function isEcbReferenceSource(source: string | null | undefined) {
  return (source ?? "").trim().toLowerCase() === ECB_REFERENCE_SOURCE;
}

/** Own source of one resolved FX rate, keyed by native currency. */
export type FxRateInfo = {
  source: string;
  /** Observation date of the rate (ECB: the reference day). */
  asOfDate: string;
  stale: boolean;
};

export type FxRateInfoMap = Record<string, FxRateInfo>;

/** Currency -> own source. Only resolved quotes; a missing rate is left out. */
export function buildFxRateInfoMap(
  rates: ReadonlyArray<
    Pick<FxRateQuote, "fromCurrency" | "source" | "asOfDate" | "stale">
  >,
): FxRateInfoMap {
  const map: FxRateInfoMap = {};
  for (const quote of rates) {
    if (quote.source === "missing") continue;
    map[normalizeCurrencyCode(quote.fromCurrency)] = {
      source: quote.source,
      asOfDate: quote.asOfDate,
      stale: Boolean(quote.stale),
    };
  }
  return map;
}

/**
 * Sources that may be displayed but never booked, stored as a trade-date rate,
 * or used to convert a price into a stored mark.
 */
export function isNonBookableFxSource(source: string | null | undefined) {
  return (
    source === "missing" ||
    source === FX_FALLBACK_SOURCE ||
    isEcbReferenceSource(source)
  );
}

/**
 * USD→EUR for a stored mark. A missing quote, the static fallback, or a daily
 * ECB reference rate is not a live rate: callers write nothing rather than
 * store a converted guess.
 */
export function usdEurRateForMark(quote: {
  source: string;
  rate: number;
}): number | null {
  if (isNonBookableFxSource(quote.source)) {
    return null;
  }
  if (!Number.isFinite(quote.rate) || !(quote.rate > 0)) return null;
  return quote.rate;
}

/** A trusted stored FX row. Callers drop fallback sources before this runs. */
export type StoredFxRow = {
  fromCurrency: string;
  toCurrency: string;
  /** ISO date the rate was observed. */
  asOfDate: string;
  /** Units of `toCurrency` per 1 `fromCurrency`. */
  rate: number;
};

function bestStoredRate(
  rows: readonly StoredFxRow[],
  from: string,
  to: string,
  date: string,
): number | null {
  const f = normalizeCurrencyCode(from);
  const t = normalizeCurrencyCode(to);
  const target = date.slice(0, 10);
  let bestAsOf = "";
  let bestRate: number | null = null;
  for (const row of rows) {
    if (normalizeCurrencyCode(row.fromCurrency) !== f) continue;
    if (normalizeCurrencyCode(row.toCurrency) !== t) continue;
    const asOf = row.asOfDate.slice(0, 10);
    if (asOf > target) continue;
    if (fxDbRateTooOld(asOf, target)) continue;
    if (!Number.isFinite(row.rate) || !(row.rate > 0)) continue;
    if (bestRate != null && asOf <= bestAsOf) continue;
    bestAsOf = asOf;
    bestRate = row.rate;
  }
  return bestRate;
}

/**
 * Display-per-1-quote on each needed date. Direct pair wins. Otherwise
 * triangulate through EUR, except when the display currency is already EUR
 * (a missing EUR rate stays missing). Keys are `historicalFxKey`.
 */
export function fxRatesToDisplayMap(
  rows: readonly StoredFxRow[],
  needs: readonly { currency: string; date: string }[],
  displayCurrency: string,
): Map<string, number> {
  const display = normalizeCurrencyCode(displayCurrency);
  const map = new Map<string, number>();
  if (!display) return map;
  for (const need of needs) {
    const quote = normalizeCurrencyCode(need.currency);
    const date = need.date.slice(0, 10);
    if (!quote || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const key = historicalFxKey(quote, display, date);
    if (map.has(key)) continue;
    if (quote === display) {
      map.set(key, 1);
      continue;
    }
    const direct = bestStoredRate(rows, quote, display, date);
    if (direct != null) {
      map.set(key, direct);
      continue;
    }
    if (display === "EUR") continue;
    const fromToEur =
      quote === "EUR" ? 1 : bestStoredRate(rows, quote, "EUR", date);
    const displayToEur = bestStoredRate(rows, display, "EUR", date);
    if (fromToEur == null || displayToEur == null) continue;
    const hub = new Map<string, number>();
    if (quote !== "EUR") hub.set(quote, fromToEur);
    hub.set(display, displayToEur);
    const crossed = triangulateRate(quote, display, hub);
    if (crossed == null || !(crossed > 0)) continue;
    map.set(key, crossed);
  }
  return map;
}
