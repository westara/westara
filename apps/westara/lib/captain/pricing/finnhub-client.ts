import "server-only";

import { finnhubQuoteFromPrint } from "@/lib/captain/pricing/finnhub-quote-currency-shared";
import { vendorMarketTime } from "@/lib/captain/pricing/market-session-shared";
import {
  detectMarket,
  type MarketRegion,
  toYfinanceSymbol,
} from "@/lib/captain/pricing/pricing-ticker-shared";

const PRICING_FETCH_TIMEOUT_MS = 12_000;
const FINNHUB_BASE = "https://finnhub.io/api/v1";

function num(value: unknown): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Map fleet tickers to Finnhub symbols (US bare symbol; EU Yahoo suffix). */
export function toFinnhubSymbol(ticker: string, market?: MarketRegion): string {
  const resolvedMarket = market ?? detectMarket(ticker);
  if (resolvedMarket === "EU") {
    return toYfinanceSymbol(ticker);
  }

  if (ticker.includes(":")) {
    return ticker.split(":")[1] ?? ticker;
  }
  return ticker;
}

export type FinnhubQuote = {
  /** Raw vendor print. */
  price: number;
  /** EUR when the listing is EUR or USD. Null when the router must convert. */
  priceEur: number | null;
  changePct: number | null;
  /** When the listing last traded. */
  marketTime: Date | null;
  /** Printed currency, including GBX for London pence. */
  nativeCurrency: string;
  priceNative: number;
  majorCurrency: string;
  minorUnitDivisor: number;
};

export async function fetchFinnhubQuote(
  symbol: string,
  apiKey: string,
  options?: { market?: MarketRegion; usdEur?: number },
): Promise<FinnhubQuote | null> {
  const market = options?.market ?? detectMarket(symbol);
  const sym = toFinnhubSymbol(symbol, market);
  const url = new URL(`${FINNHUB_BASE}/quote`);
  url.searchParams.set("symbol", sym);
  url.searchParams.set("token", apiKey);

  const res = await fetch(url, {
    next: { revalidate: 0 },
    signal: AbortSignal.timeout(PRICING_FETCH_TIMEOUT_MS),
  });
  if (res.status === 429) {
    throw new Error("finnhub_rate_limit");
  }
  if (!res.ok) return null;

  const data = (await res.json()) as {
    c?: number;
    pc?: number;
    t?: number;
  };
  const price = num(data.c);
  if (!price || price <= 0) return null;

  const prev = num(data.pc);
  const changePct = prev && prev > 0 ? ((price - prev) / prev) * 100 : null;

  const printed = finnhubQuoteFromPrint({
    symbol,
    market,
    price,
    usdEur: options?.usdEur,
  });
  if (!printed) return null;

  return {
    price,
    priceEur: printed.priceEur,
    changePct,
    marketTime: vendorMarketTime(data.t),
    nativeCurrency: printed.nativeCurrency,
    priceNative: printed.priceNative,
    majorCurrency: printed.majorCurrency,
    minorUnitDivisor: printed.minorUnitDivisor,
  };
}
