/**
 * Finnhub prints the exchange price. London is pence (GBX), Zurich is CHF,
 * and the Nordic venues are SEK, DKK, or NOK. Other EU suffixes stay EUR.
 * Pure — no DB / server-only imports.
 */

import type { MarketRegion } from "@/lib/captain/pricing/pricing-ticker-shared";

type FinnhubListing = {
  /** Currency Finnhub printed, including GBX for London pence. */
  nativeCurrency: string;
  /** Divide the printed price by this to reach the major unit. */
  minorUnitDivisor: number;
  /** Currency to look up in the FX table. */
  majorCurrency: string;
};

const VENUE_SUFFIX: Record<string, string> = {
  XLON: "L",
  XSWX: "SW",
  XSTO: "ST",
  XCSE: "CO",
  XOSL: "OL",
};

const BY_SUFFIX: Record<string, FinnhubListing> = {
  L: { nativeCurrency: "GBX", minorUnitDivisor: 100, majorCurrency: "GBP" },
  SW: { nativeCurrency: "CHF", minorUnitDivisor: 1, majorCurrency: "CHF" },
  ST: { nativeCurrency: "SEK", minorUnitDivisor: 1, majorCurrency: "SEK" },
  CO: { nativeCurrency: "DKK", minorUnitDivisor: 1, majorCurrency: "DKK" },
  OL: { nativeCurrency: "NOK", minorUnitDivisor: 1, majorCurrency: "NOK" },
};

/** Yahoo suffix, or a known venue prefix (`XLON:VOD`). */
export function finnhubListingSuffix(symbol: string): string | null {
  const upper = symbol.trim().toUpperCase();
  const colon = upper.indexOf(":");
  if (colon > 0) {
    return VENUE_SUFFIX[upper.slice(0, colon)] ?? null;
  }
  const dot = upper.lastIndexOf(".");
  if (dot <= 0 || dot === upper.length - 1) return null;
  return upper.slice(dot + 1);
}

/** Suffix wins over the market tag. Unmapped EU listings stay EUR. */
export function finnhubListingCurrency(
  symbol: string,
  market: MarketRegion,
): FinnhubListing {
  const suffix = finnhubListingSuffix(symbol);
  const mapped = suffix ? BY_SUFFIX[suffix] : undefined;
  if (mapped) return mapped;
  if (market === "EU") {
    return { nativeCurrency: "EUR", minorUnitDivisor: 1, majorCurrency: "EUR" };
  }
  return { nativeCurrency: "USD", minorUnitDivisor: 1, majorCurrency: "USD" };
}

export type FinnhubPrintedQuote = FinnhubListing & {
  /** Raw vendor print (pence for London). */
  priceNative: number;
  /**
   * EUR for an EUR listing, or USD × a positive usdEur.
   * Null when the caller must convert the major unit. Never a guessed 1.
   */
  priceEur: number | null;
};

/**
 * Printed Finnhub price. A missing or non-positive USD rate is no quote.
 * London, Zurich, and the Nordic venues leave `priceEur` null.
 */
export function finnhubQuoteFromPrint(input: {
  symbol: string;
  market: MarketRegion;
  price: number;
  usdEur?: number | null;
}): FinnhubPrintedQuote | null {
  if (!Number.isFinite(input.price) || input.price <= 0) return null;
  const listing = finnhubListingCurrency(input.symbol, input.market);
  if (listing.nativeCurrency === "EUR") {
    return { ...listing, priceNative: input.price, priceEur: input.price };
  }
  if (listing.nativeCurrency === "USD") {
    const usdEur = input.usdEur;
    if (usdEur == null || !Number.isFinite(usdEur) || usdEur <= 0) return null;
    return {
      ...listing,
      priceNative: input.price,
      priceEur: input.price * usdEur,
    };
  }
  return { ...listing, priceNative: input.price, priceEur: null };
}

/**
 * EUR from a printed quote. Uses `priceEur` when the print was already EUR
 * or USD. Otherwise multiplies major units by `rateToEur` (GBP per pence).
 * A missing rate is null, never the printed pence counted as euros.
 */
export function finnhubMajorPriceEur(
  quote: Pick<
    FinnhubPrintedQuote,
    "priceNative" | "minorUnitDivisor" | "majorCurrency" | "priceEur"
  >,
  rateToEur: number | null | undefined,
): number | null {
  if (
    quote.priceEur != null &&
    Number.isFinite(quote.priceEur) &&
    quote.priceEur > 0
  ) {
    return quote.priceEur;
  }
  if (!Number.isFinite(quote.priceNative) || quote.priceNative <= 0)
    return null;
  const divisor = quote.minorUnitDivisor > 0 ? quote.minorUnitDivisor : 1;
  const major = quote.priceNative / divisor;
  if (quote.majorCurrency === "EUR") return major;
  if (rateToEur == null || !Number.isFinite(rateToEur) || rateToEur <= 0) {
    return null;
  }
  const eur = major * rateToEur;
  return Number.isFinite(eur) && eur > 0 ? eur : null;
}
