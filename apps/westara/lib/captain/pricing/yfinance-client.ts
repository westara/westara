import "server-only";

import { isNonBookableFxSource } from "@/lib/captain/fx/fx-shared";
import { vendorMarketTime } from "@/lib/captain/pricing/market-session-shared";
import { YAHOO_FX_CACHE_SOURCE } from "@/lib/captain/pricing/price-cache-source-shared";
import { toYfinanceSymbol } from "@/lib/captain/pricing/pricing-ticker-shared";
import {
  convertYahooPriceToEur,
  normalizeYahooQuoteCurrency,
  yahooPriceInMajorUnit,
} from "@/lib/captain/pricing/yahoo-quote-currency-shared";

const PRICING_FETCH_TIMEOUT_MS = 12_000;
const YAHOO_CHART_BASE = "https://query1.finance.yahoo.com/v8/finance/chart";

function num(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export type YfinanceQuote = {
  priceEur: number;
  /** Price in the listing currency major unit (pence → pounds), before EUR conversion. */
  priceNative: number;
  changePct: number | null;
  /** Versioned: `yfinance_fx` = converted with fx-service rates (not legacy `yfinance`). */
  source: typeof YAHOO_FX_CACHE_SOURCE;
  nativeCurrency: string;
  /** Yahoo long/short name when present — for wrong-company soft checks. */
  displayName: string | null;
  /** When the listing last traded. */
  marketTime: Date | null;
};

type YahooChartResponse = {
  chart?: {
    result?: Array<{
      meta?: {
        regularMarketPrice?: number;
        regularMarketTime?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        currency?: string;
        longName?: string;
        shortName?: string;
      };
    }>;
  };
};

/** EUR per 1 unit of `currency`; null when no rate can be resolved. */
export type EurRateResolver = (currency: string) => Promise<number | null>;

/**
 * Default resolver: EUR → 1, USD → the caller's USD/EUR rate (same rate the
 * Polygon / Alpha Vantage paths use in this refresh), anything else → the FX
 * service. A `missing` or static `fallback` FX quote yields null so the caller
 * returns no quote.
 */
export function defaultYahooEurRateResolver(
  usdEur: number,
  options?: { usdEurIsFallback?: boolean },
): EurRateResolver {
  return async (currency) => {
    if (currency === "EUR") return 1;
    if (currency === "USD") {
      // A static 0.92 is not a mark. Callers pass the flag; the number alone
      // cannot tell a real rate from the fallback.
      if (options?.usdEurIsFallback) return null;
      if (Number.isFinite(usdEur) && usdEur > 0) return usdEur;
      return null;
    }
    try {
      const { getFxRateQuote } = await import("@/lib/captain/fx/fx-service");
      const quote = await getFxRateQuote(currency, "EUR");
      // A static fallback rate is not real FX: no quote rather than a price
      // off by the fallback error (e.g. CAD 0.68 vs ~0.62 = +9.5%).
      if (isNonBookableFxSource(quote.source)) {
        return null;
      }
      return Number.isFinite(quote.rate) && quote.rate > 0 ? quote.rate : null;
    } catch {
      return null;
    }
  };
}

export async function fetchYfinanceQuote(
  ticker: string,
  usdEur: number,
  resolveRateToEur?: EurRateResolver,
  options?: { usdEurIsFallback?: boolean },
): Promise<YfinanceQuote | null> {
  const resolve =
    resolveRateToEur ??
    defaultYahooEurRateResolver(usdEur, {
      usdEurIsFallback: options?.usdEurIsFallback,
    });
  const yfSymbol = toYfinanceSymbol(ticker);
  if (!yfSymbol) return null;

  const url = new URL(`${YAHOO_CHART_BASE}/${encodeURIComponent(yfSymbol)}`);
  url.searchParams.set("interval", "1d");
  url.searchParams.set("range", "1d");

  try {
    const res = await fetch(url, {
      next: { revalidate: 0 },
      signal: AbortSignal.timeout(PRICING_FETCH_TIMEOUT_MS),
      headers: {
        "User-Agent": "westara/1.0",
      },
    });
    if (!res.ok) return null;

    const data = (await res.json()) as YahooChartResponse;
    const meta = data.chart?.result?.[0]?.meta;
    const price =
      num(meta?.regularMarketPrice) ?? num(meta?.previousClose) ?? null;
    if (price == null || price <= 0) return null;

    // Unknown currency → no quote (never assume EUR or USD).
    const quoteCurrency = normalizeYahooQuoteCurrency(meta?.currency);
    if (!quoteCurrency) return null;
    const nativeCurrency = quoteCurrency.currency;
    const rateToEur =
      nativeCurrency === "EUR" ? 1 : await resolve(nativeCurrency);
    const priceEur = convertYahooPriceToEur(price, quoteCurrency, rateToEur);
    if (priceEur == null) return null;
    const prev =
      num(meta?.chartPreviousClose) ?? num(meta?.previousClose) ?? null;
    const changePct = prev && prev > 0 ? ((price - prev) / prev) * 100 : null;

    const longName = meta?.longName?.trim() || null;
    const shortName = meta?.shortName?.trim() || null;
    const displayName = longName || shortName;

    return {
      priceEur,
      priceNative: yahooPriceInMajorUnit(price, quoteCurrency),
      changePct,
      source: YAHOO_FX_CACHE_SOURCE,
      nativeCurrency,
      displayName,
      marketTime: vendorMarketTime(meta?.regularMarketTime),
    };
  } catch {
    return null;
  }
}

type YahooHistoryChartResponse = {
  chart?: {
    result?: Array<{
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          close?: Array<number | null>;
        }>;
        adjclose?: Array<{
          adjclose?: Array<number | null>;
        }>;
      };
    }>;
  };
};

function berlinDateFromUnixSeconds(seconds: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
  }).format(new Date(seconds * 1000));
}

/** Daily closes for momentum backfill — tries each Yahoo ticker candidate. */
export async function fetchYfinanceDailyHistory(
  tickers: string[],
  maxDays = 200,
): Promise<Array<{ date: string; close: number }>> {
  const seen = new Set<string>();
  let best: Array<{ date: string; close: number }> = [];

  for (const ticker of tickers) {
    const yfSymbol = toYfinanceSymbol(ticker);
    if (!yfSymbol || seen.has(yfSymbol)) continue;
    seen.add(yfSymbol);

    const url = new URL(`${YAHOO_CHART_BASE}/${encodeURIComponent(yfSymbol)}`);
    url.searchParams.set("interval", "1d");
    url.searchParams.set("range", maxDays >= 180 ? "2y" : "6mo");
    url.searchParams.set("includeAdjustedClose", "true");
    url.searchParams.set("events", "div,splits");

    try {
      const res = await fetch(url, {
        next: { revalidate: 0 },
        signal: AbortSignal.timeout(PRICING_FETCH_TIMEOUT_MS),
        headers: { "User-Agent": "westara/1.0" },
      });
      if (!res.ok) continue;

      const data = (await res.json()) as YahooHistoryChartResponse;
      const result = data.chart?.result?.[0];
      const timestamps = result?.timestamp ?? [];
      const rawCloses = result?.indicators?.quote?.[0]?.close ?? [];
      const adjCloses = result?.indicators?.adjclose?.[0]?.adjclose ?? [];
      const adjAligned =
        adjCloses.length === timestamps.length &&
        adjCloses.some((close) => close != null);
      const closes = adjAligned ? adjCloses : rawCloses;
      if (!timestamps.length || !closes.length) continue;

      const bars: Array<{ date: string; close: number }> = [];
      for (let i = 0; i < timestamps.length; i++) {
        const close = num(closes[i]);
        if (close == null || close <= 0) continue;
        bars.push({
          date: berlinDateFromUnixSeconds(timestamps[i]),
          close,
        });
      }

      const sorted = bars
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-maxDays);
      if (sorted.length > best.length) best = sorted;
      if (sorted.length >= 35) return sorted;
    } catch {}
  }

  return best;
}
