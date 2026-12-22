import "server-only";

import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import { fetchCoinGeckoPrices } from "@/lib/captain/pricing/coingecko-client";
import {
  isValidEuPricingTicker,
  normalizeEuPricingTicker,
  normalizePricingTicker,
} from "@/lib/captain/pricing/instrument-shared";
import {
  isinListingMismatchMessage,
  shouldBlockIsinListingMismatch,
} from "@/lib/captain/pricing/isin-listing-guard-shared";
import { PRICE_CACHE_E2E_SOURCE } from "@/lib/captain/pricing/price-cache-source-shared";
import type { ResolvedPricingCredentials } from "@/lib/captain/pricing/pricing-credentials";
import {
  classifyIdentifier,
  isDerivativeYahooSymbol,
  isQuotableStockTicker,
  isResolvedTickerCompatibleWithPricing,
} from "@/lib/captain/pricing/pricing-ticker-shared";
import { stockQuoteFailureMessage } from "@/lib/captain/pricing/quote-probe-shared";
import {
  isSecurityNameCompatible,
  securityNameMismatchMessage,
} from "@/lib/captain/pricing/security-name-match-shared";
import {
  fetchRoutedStockQuoteEur,
  fetchUsdEurRateQuote,
} from "@/lib/captain/pricing/stock-quote-router";
import { resolveTickerViaYahooSearch } from "@/lib/captain/pricing/yahoo-search-client";

export type QuoteProbeResult = {
  ok: boolean;
  priceEur: number | null;
  changePct: number | null;
  source: string | null;
  error: string | null;
  resolvedTicker?: string | null;
  /** ISO currency of the exchange listing (e.g. EUR, USD, CAD). */
  nativeCurrency?: string | null;
  /** Price in listing currency when available. */
  priceNative?: number | null;
};

function e2eQuoteStub(assetClass: string): QuoteProbeResult | null {
  if (process.env.E2E_SKIP_RATE_LIMITS !== "true") return null;
  if (assetClass === "cash" || assetClass === "other") {
    return {
      ok: true,
      priceEur: null,
      changePct: null,
      source: null,
      error: null,
    };
  }
  return {
    ok: true,
    priceEur: 100,
    changePct: 0,
    source: PRICE_CACHE_E2E_SOURCE,
    error: null,
  };
}

function buildCryptoQuoteFailureMessage(
  symbol: string,
  coingeckoId?: string | null,
): string {
  if (coingeckoId?.trim()) {
    return `CoinGecko returned no quote for ID "${coingeckoId.trim()}". Check the ID at coingecko.com or try the display symbol.`;
  }
  return `CoinGecko returned no quote for ${symbol}. Bitcoin uses symbol BTC.`;
}

function localTickerPart(ticker: string): string {
  const normalized = ticker.trim().toUpperCase();
  const colon = normalized.indexOf(":");
  if (colon !== -1) return normalized.slice(colon + 1);
  const dot = normalized.lastIndexOf(".");
  return dot === -1 ? normalized : normalized.slice(0, dot);
}

export async function probeInstrumentQuote(
  creds: ResolvedPricingCredentials,
  input: {
    assetClass: string;
    pricingTicker?: string;
    coingeckoId?: string | null;
    displaySymbol?: string;
    isin?: string | null;
    wkn?: string | null;
    name?: string | null;
  },
): Promise<QuoteProbeResult> {
  let ticker = normalizePricingTicker(input.pricingTicker ?? "");
  if (input.assetClass === "eu_equity" || input.assetClass === "etf") {
    ticker = normalizeEuPricingTicker(ticker);
  }
  if (ticker) {
    const local = localTickerPart(ticker);
    const localKind = classifyIdentifier(local);
    if (localKind === "wkn" || localKind === "isin") {
      ticker = "";
    }
  }
  const hasIdentifier = Boolean(
    input.isin?.trim() || input.wkn?.trim() || input.name?.trim(),
  );
  if (!ticker && !hasIdentifier) {
    return {
      ok: false,
      priceEur: null,
      changePct: null,
      source: null,
      error: "Enter a Price listing or fill ISIN/WKN for quote test.",
    };
  }

  const stub = e2eQuoteStub(input.assetClass);
  if (stub) return stub;

  if (input.assetClass === "cash" || input.assetClass === "other") {
    return {
      ok: true,
      priceEur: null,
      changePct: null,
      source: null,
      error: null,
    };
  }

  if (
    input.assetClass === "bitcoin" ||
    isBtcSymbol(input.displaySymbol ?? ticker)
  ) {
    const symbol =
      input.displaySymbol?.trim().toUpperCase() ||
      (isBtcSymbol(ticker) ? ticker : "BTC");
    const coingeckoIds = input.coingeckoId
      ? new Map([[symbol, input.coingeckoId.trim()]])
      : undefined;
    const quotes = await fetchCoinGeckoPrices(
      [symbol],
      creds.coingeckoApiKey,
      coingeckoIds,
    );
    const quote = quotes.get(symbol);
    if (!quote) {
      return {
        ok: false,
        priceEur: null,
        changePct: null,
        source: null,
        error: buildCryptoQuoteFailureMessage(symbol, input.coingeckoId),
      };
    }
    return {
      ok: true,
      priceEur: quote.priceEur,
      changePct: quote.changePct,
      source: "coingecko",
      error: null,
      nativeCurrency: "EUR",
      priceNative: quote.priceEur,
    };
  }

  const usd = await fetchUsdEurRateQuote(creds);

  try {
    const quote = await fetchRoutedStockQuoteEur({
      symbol: input.displaySymbol?.trim().toUpperCase() || ticker,
      assetClass: input.assetClass,
      creds,
      usdEur: usd.rate,
      usdEurIsFallback: usd.fallback,
      pricingTicker: ticker || null,
      isin: input.isin,
      wkn: input.wkn,
      name: input.name,
    });

    if (quote) {
      const resolved = quote.resolvedTicker ?? ticker;
      if (
        !isQuotableStockTicker(resolved, input.assetClass) ||
        isDerivativeYahooSymbol(resolved)
      ) {
        return {
          ok: false,
          priceEur: null,
          changePct: null,
          source: null,
          error: `${resolved} is a futures/derivative symbol, not a stock listing. Search listings and pick the correct EU exchange symbol.`,
        };
      }
      if (
        input.assetClass === "eu_equity" &&
        !isValidEuPricingTicker(normalizeEuPricingTicker(resolved))
      ) {
        return {
          ok: false,
          priceEur: null,
          changePct: null,
          source: null,
          error: `${resolved} is not a valid EU listing. Pick an EU exchange symbol from search results.`,
        };
      }
      if (ticker && !isResolvedTickerCompatibleWithPricing(ticker, resolved)) {
        return {
          ok: false,
          priceEur: null,
          changePct: null,
          source: null,
          error: `Quote resolved to ${resolved}, which does not match listing ${ticker}. Pick the correct exchange listing (local symbol must match).`,
        };
      }
      const expectedName = input.name?.trim() || null;
      const quoteName = quote.displayName?.trim() || null;
      if (
        expectedName &&
        quoteName &&
        !isSecurityNameCompatible(expectedName, quoteName)
      ) {
        return {
          ok: false,
          priceEur: null,
          changePct: null,
          source: null,
          error: securityNameMismatchMessage(expectedName, quoteName, resolved),
        };
      }

      // Soft ISIN check on probe only (one Yahoo search). Runtime refresh
      // stays name + price-ratio guarded without the latency cost.
      // Dual listings: Yahoo often returns US primary (BKNG) for a US ISIN while
      // the captain prices Frankfurt PCE1.F — allow when quote name already matched.
      const isin = input.isin?.trim().toUpperCase();
      if (isin && classifyIdentifier(isin) === "isin" && resolved) {
        try {
          const fromIsin = await resolveTickerViaYahooSearch(isin, {
            preferEuListing:
              input.assetClass === "eu_equity" || input.assetClass === "etf",
          });
          if (
            shouldBlockIsinListingMismatch({
              isinSuggestedTicker: fromIsin?.pricingTicker,
              resolvedTicker: resolved,
              instrumentName: expectedName,
              quoteDisplayName: quoteName,
            })
          ) {
            return {
              ok: false,
              priceEur: null,
              changePct: null,
              source: null,
              error: isinListingMismatchMessage(
                resolved,
                isin,
                fromIsin?.pricingTicker?.trim() || "another listing",
              ),
            };
          }
        } catch {
          // Search failure is non-fatal — name/price guards still apply.
        }
      }

      return {
        ok: true,
        priceEur: quote.priceEur,
        changePct: quote.changePct,
        source: quote.source,
        error: null,
        resolvedTicker: resolved,
        nativeCurrency: quote.nativeCurrency ?? null,
        priceNative: quote.priceNative ?? null,
      };
    }
  } catch (err) {
    if (err instanceof Error && err.message === "polygon_rate_limit") {
      return {
        ok: false,
        priceEur: null,
        changePct: null,
        source: null,
        error: "Polygon rate limit — try again shortly.",
      };
    }
    if (err instanceof Error && err.message === "finnhub_rate_limit") {
      return {
        ok: false,
        priceEur: null,
        changePct: null,
        source: null,
        error: "Finnhub rate limit — try again shortly.",
      };
    }
  }

  return {
    ok: false,
    priceEur: null,
    changePct: null,
    source: null,
    error: stockQuoteFailureMessage({
      assetClass: input.assetClass,
      ticker: ticker || input.wkn?.trim() || input.isin?.trim() || "",
      displaySymbol: input.displaySymbol,
      wkn: input.wkn,
      isin: input.isin,
    }),
  };
}
