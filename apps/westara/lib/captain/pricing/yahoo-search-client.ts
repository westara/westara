import "server-only";

import {
  classifyIdentifier,
  isDerivativeYahooSymbol,
  isYahooEuSuffix,
  normalizeTickerInput,
  toPolygonTicker,
} from "@/lib/captain/pricing/pricing-ticker-shared";

const PRICING_FETCH_TIMEOUT_MS = 10_000;
const YAHOO_SEARCH_URL = "https://query2.finance.yahoo.com/v1/finance/search";

export type YahooSearchMatch = {
  symbol: string;
  pricingTicker: string;
  name: string;
  exchange: string;
  isEu: boolean;
  /** Listing currency when Yahoo provides it, else inferred from venue. */
  currency: string | null;
};

type YahooSearchResponse = {
  quotes?: Array<{
    symbol?: string;
    shortname?: string;
    longname?: string;
    exchange?: string;
    quoteType?: string;
    currency?: string;
  }>;
};

type YahooSearchQuote = NonNullable<YahooSearchResponse["quotes"]>[number];

function isEquityQuote(quoteType: string | undefined): boolean {
  if (!quoteType) return false;
  const t = quoteType.toUpperCase();
  return t === "EQUITY" || t === "ETF";
}

function isSearchableStockQuote(quote: YahooSearchQuote): boolean {
  const symbol = quote.symbol?.trim().toUpperCase() ?? "";
  if (!symbol || isDerivativeYahooSymbol(symbol)) return false;
  return isEquityQuote(quote.quoteType);
}

const EU_YAHOO_EXCHANGES = new Set([
  "BER",
  "DUS",
  "ETR",
  "FRA",
  "GER",
  "HAM",
  "MUN",
  "STU",
  "XETRA",
  "XETR",
  "AMS",
  "BRU",
  "MIL",
  "PAR",
  "SWX",
  "VIE",
  "IOB",
  "LSE",
]);

function isEuSearchQuote(quote: {
  symbol?: string;
  exchange?: string;
}): boolean {
  const symbol = quote.symbol?.trim().toUpperCase() ?? "";
  if (symbol && isYahooEuSuffix(symbol)) return true;
  const exchange = quote.exchange?.trim().toUpperCase() ?? "";
  return EU_YAHOO_EXCHANGES.has(exchange);
}

function pickSearchQuote(
  quotes: NonNullable<YahooSearchResponse["quotes"]>,
  preferEuListing: boolean,
) {
  const equities = quotes.filter((quote) => isSearchableStockQuote(quote));
  if (!equities.length) return null;
  if (!preferEuListing) return equities[0] ?? null;
  return (
    equities.find((quote) => isEuSearchQuote(quote)) ?? equities[0] ?? null
  );
}

/**
 * Best-effort listing currency for search results.
 * Only returns a code when confidence is high (Yahoo field, venue suffix, or
 * known exchange). Bare unknown tickers stay null so the UI does not invent USD.
 */
export function inferListingCurrency(input: {
  symbol: string;
  exchange?: string;
  currency?: string | null;
}): string | null {
  const fromYahoo = input.currency?.trim().toUpperCase();
  if (fromYahoo && /^[A-Z]{3}$/.test(fromYahoo)) return fromYahoo;

  const symbol = input.symbol.trim().toUpperCase();
  const exchange = input.exchange?.trim().toUpperCase() ?? "";

  if (symbol.endsWith(".T")) return "JPY";
  if (
    symbol.endsWith(".V") ||
    symbol.endsWith(".TO") ||
    symbol.endsWith(".NE") ||
    symbol.endsWith(".CN")
  ) {
    return "CAD";
  }
  if (symbol.endsWith(".L") || symbol.endsWith(".IL") || exchange === "LSE") {
    return "GBP";
  }
  if (symbol.endsWith(".SW") || exchange === "SWX") return "CHF";
  if (symbol.endsWith(".HK")) return "HKD";
  if (symbol.endsWith(".AX")) return "AUD";
  if (isYahooEuSuffix(symbol) || EU_YAHOO_EXCHANGES.has(exchange)) {
    return "EUR";
  }
  const usExchanges = new Set([
    "NMS",
    "NYQ",
    "NGM",
    "NCM",
    "PCX",
    "ASE",
    "OQX",
    "PNK",
    "OTC",
    "NYSE",
    "NASDAQ",
  ]);
  if (symbol.endsWith(".US") || usExchanges.has(exchange)) return "USD";
  return null;
}

function quoteToMatch(quote: YahooSearchQuote): YahooSearchMatch | null {
  if (!quote.symbol?.trim()) return null;
  const symbol = quote.symbol.trim().toUpperCase();
  const exchange = quote.exchange ?? "";
  return {
    symbol,
    pricingTicker: toPolygonTicker(symbol),
    name: quote.longname ?? quote.shortname ?? symbol,
    exchange,
    isEu: isEuSearchQuote(quote),
    currency: inferListingCurrency({
      symbol,
      exchange,
      currency: quote.currency,
    }),
  };
}

async function fetchYahooSearchQuotes(
  query: string,
  quotesCount: number,
): Promise<YahooSearchQuote[]> {
  const url = new URL(YAHOO_SEARCH_URL);
  url.searchParams.set("q", query.trim());
  url.searchParams.set("quotesCount", String(quotesCount));
  url.searchParams.set("newsCount", "0");

  const res = await fetch(url, {
    next: { revalidate: 0 },
    signal: AbortSignal.timeout(PRICING_FETCH_TIMEOUT_MS),
    headers: {
      "User-Agent": "westara/1.0",
    },
  });
  if (!res.ok) return [];

  const data = (await res.json()) as YahooSearchResponse;
  return data.quotes ?? [];
}

/** List equity/ETF matches for user picker (bare symbols allowed). */
export async function searchTickersViaYahoo(
  query: string,
  options?: { preferEuListing?: boolean; limit?: number },
): Promise<YahooSearchMatch[]> {
  const normalized = normalizeTickerInput(query);
  if (!normalized || normalized.length < 2) return [];

  const limit = Math.max(1, Math.min(options?.limit ?? 10, 20));

  try {
    const quotes = await fetchYahooSearchQuotes(query, Math.min(limit * 2, 20));
    const equities = quotes.filter((quote) => isSearchableStockQuote(quote));

    const sorted = options?.preferEuListing
      ? [...equities].sort((a, b) => {
          const aEu = isEuSearchQuote(a) ? 0 : 1;
          const bEu = isEuSearchQuote(b) ? 0 : 1;
          return aEu - bEu;
        })
      : equities;

    const seen = new Set<string>();
    const results: YahooSearchMatch[] = [];
    for (const quote of sorted) {
      const match = quoteToMatch(quote);
      if (!match || seen.has(match.symbol)) continue;
      seen.add(match.symbol);
      results.push(match);
      if (results.length >= limit) break;
    }
    return results;
  } catch {
    return [];
  }
}

/** Resolve ISIN, WKN, company name, or ambiguous text to a market ticker via Yahoo search. */
export async function resolveTickerViaYahooSearch(
  query: string,
  options?: { preferEuListing?: boolean },
): Promise<YahooSearchMatch | null> {
  const normalized = normalizeTickerInput(query);
  if (!normalized) return null;

  const kind = classifyIdentifier(normalized);
  if (kind === "symbol" && !normalized.includes(" ")) {
    return null;
  }

  try {
    const quotes = await fetchYahooSearchQuotes(query, 6);
    const match = pickSearchQuote(quotes, options?.preferEuListing === true);
    if (!match?.symbol) return null;
    return quoteToMatch(match);
  } catch {
    return null;
  }
}
