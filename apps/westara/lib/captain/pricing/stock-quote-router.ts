import "server-only";

import { fetchYahooFxPair } from "@/lib/captain/fx/fx-yahoo";
import { fetchFinnhubQuote } from "@/lib/captain/pricing/finnhub-client";
import { finnhubMajorPriceEur } from "@/lib/captain/pricing/finnhub-quote-currency-shared";
import { simplifySecurityNameForSearch } from "@/lib/captain/pricing/instrument-search-shared";
import { resolveOpenFigiListing } from "@/lib/captain/pricing/openfigi-client";
import {
  fetchPolygonQuote,
  fetchPolygonUsdEur,
} from "@/lib/captain/pricing/polygon-client";
import { quoteUsedFallbackUsdRate } from "@/lib/captain/pricing/price-cache-source-shared";
import type { ResolvedPricingCredentials } from "@/lib/captain/pricing/pricing-credentials";
import {
  classifyIdentifier,
  type detectMarket,
  isConcretePricingListing,
  isDerivativeYahooSymbol,
  isQuotableStockTicker,
  isResolvedTickerCompatibleWithPricing,
  resolvePricingTickerSync,
  sharedKeyQuoteTickerCandidates,
  stockQuoteTickerCandidates,
  toYfinanceSymbol,
} from "@/lib/captain/pricing/pricing-ticker-shared";
import { isSecurityNameCompatible } from "@/lib/captain/pricing/security-name-match-shared";
import {
  knownPricingTickerForSymbol,
  knownPricingTickerForWkn,
} from "@/lib/captain/pricing/wkn-ticker-shared";
import { resolveTickerViaYahooSearch } from "@/lib/captain/pricing/yahoo-search-client";
import { fetchYfinanceQuote } from "@/lib/captain/pricing/yfinance-client";

export type StockQuoteResult = {
  priceEur: number;
  changePct: number | null;
  source: string;
  resolvedTicker?: string;
  /** Listing currency when known (e.g. EUR, USD, CAD, JPY). */
  nativeCurrency?: string;
  /** Price in listing currency when known. */
  priceNative?: number;
  /** Vendor security name when known (Yahoo long/short). */
  displayName?: string | null;
  /** When the listing last traded, where the vendor says (Yahoo, Finnhub). */
  marketTime?: Date | null;
};

const PRICING_FETCH_TIMEOUT_MS = 12_000;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function num(value: string | undefined): number | null {
  if (!value) return null;
  const cleaned = value.replace("%", "").trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

async function fetchAlphaVantageQuote(
  symbol: string,
  apiKey: string,
): Promise<{
  priceUsd: number;
  changePct: number | null;
} | null> {
  const url = new URL("https://www.alphavantage.co/query");
  url.searchParams.set("function", "GLOBAL_QUOTE");
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("apikey", apiKey);

  const res = await fetch(url, {
    next: { revalidate: 0 },
    signal: AbortSignal.timeout(PRICING_FETCH_TIMEOUT_MS),
  });
  if (!res.ok) return null;

  const data = (await res.json()) as {
    "Global Quote"?: Record<string, string>;
    Note?: string;
    Information?: string;
  };

  if (data.Note || data.Information) return null;

  const quote = data["Global Quote"];
  const priceUsd = num(quote?.["05. price"]);
  if (priceUsd == null || priceUsd <= 0) return null;

  return {
    priceUsd,
    changePct: num(quote?.["10. change percent"]),
  };
}

/**
 * When the portfolio name is known, reject quotes whose Yahoo display name
 * clearly belongs to a different company. Paid vendors often omit names —
 * we soft-check via one Yahoo meta fetch on the resolved ticker.
 * Returns true when this candidate should be skipped.
 */
async function shouldSkipQuoteForNameMismatch(input: {
  expectedName?: string | null;
  resolvedTicker: string;
  displayName?: string | null;
  usdEur: number;
}): Promise<boolean> {
  const expected = input.expectedName?.trim();
  if (!expected) return false;

  let quoteName = input.displayName?.trim() || null;
  if (!quoteName) {
    const yf = await fetchYfinanceQuote(input.resolvedTicker, input.usdEur);
    quoteName = yf?.displayName?.trim() || null;
  }
  if (!quoteName) return false;
  return !isSecurityNameCompatible(expected, quoteName);
}

async function tryYfinanceCandidates(
  candidates: string[],
  usdEur: number,
  preferredPricingTicker?: string | null,
  expectedName?: string | null,
  usdEurIsFallback = false,
): Promise<StockQuoteResult | null> {
  const seen = new Set<string>();
  for (const ticker of candidates) {
    if (!isQuotableStockTicker(ticker) || isDerivativeYahooSymbol(ticker)) {
      continue;
    }
    if (
      !isResolvedTickerCompatibleWithPricing(preferredPricingTicker, ticker)
    ) {
      continue;
    }
    const yf = toYfinanceSymbol(ticker);
    if (!yf || seen.has(yf)) continue;
    seen.add(yf);

    const q = await fetchYfinanceQuote(ticker, usdEur, undefined, {
      usdEurIsFallback,
    });
    if (q) {
      if (
        await shouldSkipQuoteForNameMismatch({
          expectedName,
          resolvedTicker: ticker,
          displayName: q.displayName,
          usdEur,
        })
      ) {
        // Wrong company on this candidate — keep trying (e.g. bare TOI vs 60D.F).
        continue;
      }
      return {
        priceEur: q.priceEur,
        changePct: q.changePct,
        source: q.source,
        resolvedTicker: ticker,
        nativeCurrency: q.nativeCurrency,
        priceNative: q.priceNative,
        displayName: q.displayName,
        marketTime: q.marketTime,
      };
    }
  }
  return null;
}

async function tryPolygonCandidates(
  candidates: string[],
  apiKey: string,
  usdEur: number,
  preferredPricingTicker?: string | null,
  expectedName?: string | null,
): Promise<StockQuoteResult | null> {
  const seen = new Set<string>();
  for (const ticker of candidates) {
    const normalized = ticker.trim().toUpperCase();
    if (!normalized || seen.has(normalized)) continue;
    if (
      !isResolvedTickerCompatibleWithPricing(preferredPricingTicker, normalized)
    ) {
      continue;
    }
    seen.add(normalized);

    try {
      const q = await fetchPolygonQuote(normalized, apiKey);
      if (q) {
        if (
          await shouldSkipQuoteForNameMismatch({
            expectedName,
            resolvedTicker: normalized,
            usdEur,
          })
        ) {
          continue;
        }
        return {
          priceEur: q.priceUsd * usdEur,
          changePct: q.changePct,
          source: q.source,
          resolvedTicker: normalized,
          nativeCurrency: "USD",
          priceNative: q.priceUsd,
        };
      }
    } catch (err) {
      if (err instanceof Error && err.message === "polygon_rate_limit") {
        throw err;
      }
    }
  }
  return null;
}

async function tryFinnhubCandidates(
  candidates: string[],
  apiKey: string,
  usdEur: number,
  market: ReturnType<typeof detectMarket>,
  preferredPricingTicker?: string | null,
  expectedName?: string | null,
): Promise<StockQuoteResult | null> {
  const seen = new Set<string>();
  for (const ticker of candidates) {
    const normalized = ticker.trim().toUpperCase();
    if (!normalized || seen.has(normalized)) continue;
    if (
      !isResolvedTickerCompatibleWithPricing(preferredPricingTicker, normalized)
    ) {
      continue;
    }
    seen.add(normalized);

    try {
      const q = await fetchFinnhubQuote(normalized, apiKey, {
        market,
        usdEur,
      });
      if (q) {
        if (
          await shouldSkipQuoteForNameMismatch({
            expectedName,
            resolvedTicker: normalized,
            usdEur,
          })
        ) {
          continue;
        }
        let priceEur = q.priceEur;
        if (priceEur == null) {
          const { getFxRateQuote } = await import(
            "@/lib/captain/fx/fx-service"
          );
          const { isNonBookableFxSource } = await import(
            "@/lib/captain/fx/fx-shared"
          );
          const quote = await getFxRateQuote(q.majorCurrency, "EUR");
          if (isNonBookableFxSource(quote.source)) {
            continue;
          }
          priceEur = finnhubMajorPriceEur(q, quote.rate);
        }
        if (priceEur == null || !Number.isFinite(priceEur) || priceEur <= 0) {
          continue;
        }
        return {
          priceEur,
          changePct: q.changePct,
          source: "finnhub",
          marketTime: q.marketTime,
          resolvedTicker: normalized,
          nativeCurrency: q.nativeCurrency,
          priceNative: q.priceNative,
        };
      }
    } catch (err) {
      if (err instanceof Error && err.message === "finnhub_rate_limit") {
        throw err;
      }
    }
  }
  return null;
}

async function tryAlphaVantageCandidates(
  candidates: string[],
  apiKey: string,
  usdEur: number,
  preferredPricingTicker?: string | null,
  expectedName?: string | null,
): Promise<StockQuoteResult | null> {
  const seen = new Set<string>();
  for (const ticker of candidates) {
    const normalized = ticker.trim().toUpperCase();
    if (!normalized || seen.has(normalized)) continue;
    if (
      !isResolvedTickerCompatibleWithPricing(preferredPricingTicker, normalized)
    ) {
      continue;
    }
    seen.add(normalized);

    const q = await fetchAlphaVantageQuote(normalized, apiKey);
    if (q) {
      if (
        await shouldSkipQuoteForNameMismatch({
          expectedName,
          resolvedTicker: normalized,
          usdEur,
        })
      ) {
        continue;
      }
      return {
        priceEur: q.priceUsd * usdEur,
        changePct: q.changePct,
        source: "alpha_vantage",
        resolvedTicker: normalized,
        nativeCurrency: "USD",
        priceNative: q.priceUsd,
      };
    }
  }
  return null;
}

/** USD→EUR for a refresh; `fallback` = the static env rate (not a real FX). */
export type UsdEurRateQuote = { rate: number; fallback: boolean };

export { quoteUsedFallbackUsdRate };

async function fetchAlphaVantageUsdEur(apiKey: string): Promise<number | null> {
  const url = new URL("https://www.alphavantage.co/query");
  url.searchParams.set("function", "CURRENCY_EXCHANGE_RATE");
  url.searchParams.set("from_currency", "USD");
  url.searchParams.set("to_currency", "EUR");
  url.searchParams.set("apikey", apiKey);
  try {
    const res = await fetch(url, {
      next: { revalidate: 0 },
      signal: AbortSignal.timeout(PRICING_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      "Realtime Currency Exchange Rate"?: {
        "5. Exchange Rate"?: string;
      };
    };
    const rate = Number(
      data["Realtime Currency Exchange Rate"]?.["5. Exchange Rate"],
    );
    return Number.isFinite(rate) && rate > 0 ? rate : null;
  } catch {
    return null;
  }
}

/**
 * Polygon → Alpha Vantage → keyless Yahoo → static fallback. Callers must not
 * store prices converted with a `fallback` rate as fresh marks.
 */
export async function fetchUsdEurRateQuote(
  creds: ResolvedPricingCredentials,
): Promise<UsdEurRateQuote> {
  if (creds.polygonApiKey) {
    try {
      const rate = await fetchPolygonUsdEur(creds.polygonApiKey);
      if (rate && rate > 0) return { rate, fallback: false };
    } catch {
      // fall through
    }
  }
  if (creds.alphaVantageApiKey) {
    const rate = await fetchAlphaVantageUsdEur(creds.alphaVantageApiKey);
    if (rate && rate > 0) return { rate, fallback: false };
  }
  const yahoo = await fetchYahooFxPair("USD", "EUR");
  if (yahoo && yahoo > 0) return { rate: yahoo, fallback: false };
  return { rate: creds.eurUsdFallback, fallback: true };
}

export async function fetchUsdEurRate(
  creds: ResolvedPricingCredentials,
): Promise<number> {
  return (await fetchUsdEurRateQuote(creds)).rate;
}

function localTickerPart(ticker: string): string {
  const normalized = ticker.trim().toUpperCase();
  const colon = normalized.indexOf(":");
  return colon === -1 ? normalized : normalized.slice(colon + 1);
}

function yahooSearchQuery(query: string): string {
  if (classifyIdentifier(query) !== "name" && !query.includes(" ")) {
    return query;
  }
  return simplifySecurityNameForSearch(query) || query;
}

async function searchPricingTicker(
  queries: Array<string | null | undefined>,
  assetClass?: string,
): Promise<string | null> {
  const preferEuListing = assetClass === "eu_equity" || assetClass === "etf";
  const seen = new Set<string>();
  for (const query of queries) {
    const trimmed = query?.trim();
    if (!trimmed) continue;
    const yahooQuery = yahooSearchQuery(trimmed);
    const key = yahooQuery.toUpperCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const searched = await resolveTickerViaYahooSearch(yahooQuery, {
      preferEuListing,
    });
    if (searched) return searched.pricingTicker;
  }
  return null;
}

function catalogListingForInput(input: {
  symbol: string;
  assetClass: string;
  pricingTicker?: string | null;
  wkn?: string | null;
}): string | null {
  if (input.assetClass !== "eu_equity" && input.assetClass !== "etf") {
    return null;
  }
  const explicitLocal = input.pricingTicker?.trim()
    ? localTickerPart(input.pricingTicker)
    : "";
  return (
    knownPricingTickerForWkn(input.wkn) ??
    knownPricingTickerForWkn(explicitLocal) ??
    knownPricingTickerForSymbol(input.symbol) ??
    knownPricingTickerForSymbol(explicitLocal)
  );
}

/**
 * Last resort for ISIN/WKN-only rows: OpenFIGI maps the identifier to a
 * listing (mapping only; the quote itself still goes through this router).
 */
async function openFigiPricingTicker(input: {
  symbol: string;
  isin?: string | null;
  wkn?: string | null;
  explicitLocal?: string | null;
}): Promise<string | null> {
  const local = (value: string | null | undefined) => {
    const v = value?.trim().toUpperCase() ?? "";
    return v && classifyIdentifier(v) === "wkn" ? v : null;
  };
  const isinLike = (value: string | null | undefined) => {
    const v = value?.trim().toUpperCase() ?? "";
    return v && classifyIdentifier(v) === "isin" ? v : null;
  };
  const isin =
    isinLike(input.isin) ??
    isinLike(input.explicitLocal) ??
    isinLike(localTickerPart(input.symbol));
  const wkn =
    local(input.wkn) ??
    local(input.explicitLocal) ??
    local(localTickerPart(input.symbol));
  if (!isin && !wkn) return null;
  try {
    const listing = await resolveOpenFigiListing({ isin, wkn });
    return listing?.pricingTicker ?? null;
  } catch {
    return null;
  }
}

export async function resolveStockPricingTicker(input: {
  symbol: string;
  assetClass: string;
  pricingTicker?: string | null;
  isin?: string | null;
  wkn?: string | null;
  name?: string | null;
}): Promise<string | null> {
  const explicit = input.pricingTicker?.trim();
  const explicitLocal = explicit ? localTickerPart(explicit) : null;
  const explicitKind = explicit
    ? classifyIdentifier(explicitLocal ?? explicit)
    : null;

  const explicitIsConcrete = Boolean(
    explicit && isConcretePricingListing(explicit),
  );

  // Venue / Yahoo-suffix listings (XFRA:9WY) win over WKN + bank-name search.
  // Digit-leading locals used to look like names and Yahoo then returned
  // Latecoere for "TEXAS PAC.LD CORP. DL-,01".
  if (!explicitIsConcrete) {
    const fromCatalog = catalogListingForInput({
      symbol: input.symbol,
      assetClass: input.assetClass,
      pricingTicker: explicit,
      wkn: input.wkn,
    });
    if (fromCatalog) return fromCatalog;

    const fromIdentifiers = await searchPricingTicker(
      [
        input.isin,
        input.wkn,
        explicitKind === "wkn" || explicitKind === "isin"
          ? (explicitLocal ?? explicit)
          : null,
        input.name,
        explicit,
        input.symbol,
      ],
      input.assetClass,
    );
    if (fromIdentifiers) return fromIdentifiers;
  }

  if (explicit) {
    const localKind = classifyIdentifier(explicitLocal ?? explicit);
    if (localKind === "wkn" || localKind === "isin") {
      return await openFigiPricingTicker({
        symbol: input.symbol,
        isin: input.isin,
        wkn: input.wkn,
        explicitLocal,
      });
    }

    const sync = resolvePricingTickerSync(explicit, input.assetClass);
    if (sync && localKind === "symbol") {
      return sync;
    }

    const searched = await resolveTickerViaYahooSearch(explicit, {
      preferEuListing:
        input.assetClass === "eu_equity" || input.assetClass === "etf",
    });
    if (searched) return searched.pricingTicker;

    return sync;
  }

  const symbolLocal = localTickerPart(input.symbol);
  const symbolKind = classifyIdentifier(symbolLocal);
  if (symbolKind === "wkn" || symbolKind === "isin" || symbolKind === "name") {
    const fromIdentifiers = await searchPricingTicker(
      [input.isin, input.wkn, input.symbol, input.name],
      input.assetClass,
    );
    if (fromIdentifiers) return fromIdentifiers;
    return await openFigiPricingTicker({
      symbol: input.symbol,
      isin: input.isin,
      wkn: input.wkn,
    });
  }

  const sync = resolvePricingTickerSync(input.symbol, input.assetClass);
  if (sync && symbolKind === "symbol") {
    return sync;
  }

  const searched = await resolveTickerViaYahooSearch(input.symbol);
  if (searched) return searched.pricingTicker;

  return sync;
}

export async function fetchRoutedStockQuoteEur(input: {
  symbol: string;
  assetClass: string;
  creds: ResolvedPricingCredentials;
  usdEur: number;
  pricingTicker?: string | null;
  isin?: string | null;
  wkn?: string | null;
  name?: string | null;
  /**
   * Shared price_cache key fetch (S0): vendor candidates come from the key
   * alone (`sharedKeyQuoteTickerCandidates`), incl. the EU exchange fallback.
   */
  sharedKey?: boolean;
  /** Static USD/EUR fallback. Quotes converted with it are not returned. */
  usdEurIsFallback?: boolean;
}): Promise<StockQuoteResult | null> {
  const resolvedTicker = await resolveStockPricingTicker(input);
  const routes = input.sharedKey
    ? sharedKeyQuoteTickerCandidates({
        keySymbol: input.symbol,
        assetClass: input.assetClass,
        resolvedTicker,
      })
    : stockQuoteTickerCandidates({
        symbol: input.symbol,
        assetClass: input.assetClass,
        pricingTicker: resolvedTicker,
      });

  const polygonCandidates = [
    ...new Set(routes.polygon.map((t) => t.toUpperCase())),
  ];
  const yfinanceCandidates = [
    ...new Set(routes.yfinance.map((t) => t.toUpperCase())),
  ];

  const preferredPricing = resolvedTicker ?? input.pricingTicker;
  const expectedName = input.name?.trim() || null;
  const usdEurIsFallback = input.usdEurIsFallback === true;
  const accept = (quote: StockQuoteResult | null): StockQuoteResult | null => {
    if (!quote || quoteUsedFallbackUsdRate(quote, usdEurIsFallback)) {
      return null;
    }
    return quote;
  };

  if (routes.market === "EU") {
    const yf = accept(
      await tryYfinanceCandidates(
        yfinanceCandidates,
        input.usdEur,
        preferredPricing,
        expectedName,
        usdEurIsFallback,
      ),
    );
    if (yf) return yf;

    if (input.creds.polygonApiKey) {
      const polygon = accept(
        await tryPolygonCandidates(
          polygonCandidates,
          input.creds.polygonApiKey,
          input.usdEur,
          preferredPricing,
          expectedName,
        ),
      );
      if (polygon) return polygon;
    }

    if (input.creds.finnhubApiKey) {
      const finnhub = accept(
        await tryFinnhubCandidates(
          yfinanceCandidates,
          input.creds.finnhubApiKey,
          input.usdEur,
          routes.market,
          preferredPricing,
          expectedName,
        ),
      );
      if (finnhub) return finnhub;
    }
  } else {
    if (input.creds.polygonApiKey) {
      const polygon = accept(
        await tryPolygonCandidates(
          polygonCandidates,
          input.creds.polygonApiKey,
          input.usdEur,
          preferredPricing,
          expectedName,
        ),
      );
      if (polygon) return polygon;
    }

    if (input.creds.finnhubApiKey) {
      const finnhub = accept(
        await tryFinnhubCandidates(
          polygonCandidates,
          input.creds.finnhubApiKey,
          input.usdEur,
          routes.market,
          preferredPricing,
          expectedName,
        ),
      );
      if (finnhub) return finnhub;
    }

    const yf = accept(
      await tryYfinanceCandidates(
        yfinanceCandidates,
        input.usdEur,
        preferredPricing,
        expectedName,
        usdEurIsFallback,
      ),
    );
    if (yf) return yf;
  }

  if (input.creds.alphaVantageApiKey) {
    return accept(
      await tryAlphaVantageCandidates(
        polygonCandidates,
        input.creds.alphaVantageApiKey,
        input.usdEur,
        preferredPricing,
        expectedName,
      ),
    );
  }

  return null;
}

export async function fetchRoutedStockQuotesSequential(
  items: Array<{
    symbol: string;
    assetClass: string;
    pricingTicker?: string | null;
  }>,
  creds: ResolvedPricingCredentials,
  usdEur: number,
): Promise<Map<string, StockQuoteResult | null>> {
  const useAvThrottle =
    !creds.polygonApiKey &&
    !creds.finnhubApiKey &&
    Boolean(creds.alphaVantageApiKey);

  const results = new Map<string, StockQuoteResult | null>();

  for (const [index, item] of items.entries()) {
    const key = `${item.symbol}:${item.assetClass}`;
    try {
      results.set(
        key,
        await fetchRoutedStockQuoteEur({
          ...item,
          creds,
          usdEur,
        }),
      );
    } catch {
      results.set(key, null);
    }

    if (useAvThrottle && index < items.length - 1) {
      await sleep(12_000);
    }
  }

  return results;
}
