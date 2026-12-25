/** Client-safe helpers for Fleet native-currency FX tooltips. */

import { formatDateTime } from "@/lib/captain/core/formatters";
import {
  type FxRateInfo,
  type FxRateInfoMap,
  isEcbReferenceSource,
} from "@/lib/captain/fx/fx-shared";
import {
  DEFAULT_CAPTAIN_LOCALE,
  formatLocaleForUiLocale,
  numberFormatLocale,
  numericDateFormatLocale,
} from "@/lib/i18n/config";

const DEFAULT_FX_FORMAT_LOCALE = formatLocaleForUiLocale(
  DEFAULT_CAPTAIN_LOCALE,
);

export function normalizeFleetCurrency(code: string, fallback = "EUR"): string {
  return code.trim().toUpperCase() || fallback;
}

export function isNonBaseFleetCurrency(
  currency: string,
  baseCurrency: string,
): boolean {
  const base = normalizeFleetCurrency(baseCurrency);
  const ccy = normalizeFleetCurrency(currency, base);
  return ccy !== base;
}

export function shouldShowMarketValueFxTooltip(
  currency: string,
  baseCurrency: string,
  marketValueNative: number | null | undefined,
  fxRate: number | null | undefined,
): boolean {
  if (!isNonBaseFleetCurrency(currency, baseCurrency)) return false;
  if (marketValueNative == null || !Number.isFinite(marketValueNative)) {
    return false;
  }
  if (fxRate == null || !Number.isFinite(fxRate) || fxRate <= 0) return false;
  return true;
}

/** Foreign book currency but rate/native incomplete — still surface a calm hint. */
export function shouldShowMarketValueFxPending(
  currency: string,
  baseCurrency: string,
  marketValueNative: number | null | undefined,
  fxRate: number | null | undefined,
): boolean {
  if (!isNonBaseFleetCurrency(currency, baseCurrency)) return false;
  return !shouldShowMarketValueFxTooltip(
    currency,
    baseCurrency,
    marketValueNative,
    fxRate,
  );
}

/** Locale required — callers pass captain format locale (e.g. de-DE / en-US). */
export function formatFleetFxTimestamp(
  value: string | null | undefined,
  locale: string,
): string | null {
  if (!value) return null;
  const label = formatDateTime(value, locale);
  return label === "—" ? null : label;
}

/** ISO observation date (YYYY-MM-DD) as a locale date. Null when unparseable. */
export function formatFxReferenceDate(
  value: string | null | undefined,
  locale: string,
): string | null {
  const day = value?.slice(0, 10) ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(numericDateFormatLocale(locale), {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(date);
}

/**
 * Display precision for live FX multipliers (base per 1 native).
 * 4 dp is enough for household books without engineer noise.
 */
export function formatFxRateMultiplier(
  rate: number,
  formatLocale = DEFAULT_FX_FORMAT_LOCALE,
): string {
  if (!Number.isFinite(rate) || rate <= 0) return "—";
  const digits = rate >= 100 ? 2 : 4;
  return new Intl.NumberFormat(numberFormatLocale(formatLocale), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(rate);
}

/**
 * Human FX line parts: 1 USD = 0,9234 EUR
 * (`fxRate` = base units per 1 native unit).
 */
export function formatFxRatePair(
  nativeCurrency: string,
  baseCurrency: string,
  rate: number,
  formatLocale = DEFAULT_FX_FORMAT_LOCALE,
): { native: string; base: string; rateLabel: string } {
  const native = normalizeFleetCurrency(nativeCurrency);
  const base = normalizeFleetCurrency(baseCurrency);
  return {
    native,
    base,
    rateLabel: formatFxRateMultiplier(rate, formatLocale),
  };
}

/** Gold cash/BTC balances stay gold at zero and above. A minus saldo is crimson. */
export function marketValueBalanceToneClass(
  accent: "default" | "gold",
  value: number,
): string {
  if (accent === "gold" && Number.isFinite(value) && value < 0) {
    return "text-[var(--captain-crimson)]";
  }
  if (accent === "gold") return "text-[var(--captain-gold)]";
  return "text-foreground";
}

/** Own FX source of a native currency; null for base, BTC, or unresolved. */
export function fxRateInfoForCurrency(
  info: FxRateInfoMap | null | undefined,
  currency: string,
  baseCurrency: string,
): FxRateInfo | null {
  if (!isNonBaseFleetCurrency(currency, baseCurrency)) return null;
  return info?.[normalizeFleetCurrency(currency)] ?? null;
}

/** Observation date when this rate's OWN source is the ECB reference. */
export function ecbReferenceDateForRate(
  rate: FxRateInfo | null | undefined,
): string | null {
  return rate && isEcbReferenceSource(rate.source) ? rate.asOfDate : null;
}

/**
 * Amber stale line for one rate. An ECB reference rate is labelled by the
 * reference note instead. A rate with no known source follows the page flag.
 */
export function shouldShowFxStaleLine(
  pageStale: boolean | undefined,
  rate: FxRateInfo | null | undefined,
): boolean {
  if (!rate) return Boolean(pageStale);
  if (isEcbReferenceSource(rate.source)) return false;
  return rate.stale;
}

type DisplayedFxPair = { native: string; kind: "btc" | "xbt" | "fiat" };

/**
 * Tooltip / whisper summary over the displayed pairs: one ECB note date per
 * ECB pair, and the stale line while any displayed non-ECB rate is stale or
 * fallback. Without any known source it follows the page flag.
 */
export function summarizeDisplayedFxPairs(
  pairs: readonly DisplayedFxPair[],
  info: FxRateInfoMap | null | undefined,
  pageStale: boolean | undefined,
): { ecbDates: string[]; showStale: boolean } {
  const dates = new Set<string>();
  let known = 0;
  let stale = false;
  for (const pair of pairs) {
    const key =
      pair.kind === "btc"
        ? "BTC"
        : pair.kind === "fiat"
          ? normalizeFleetCurrency(pair.native)
          : null;
    const rate = key ? (info?.[key] ?? null) : null;
    if (!rate) continue;
    known += 1;
    const date = ecbReferenceDateForRate(rate);
    if (date) dates.add(date);
    else if (rate.stale) stale = true;
  }
  return {
    ecbDates: [...dates].sort(),
    showStale: known === 0 ? Boolean(pageStale) : stale,
  };
}
