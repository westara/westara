import { describe, expect, it } from "vitest";

import {
  finnhubListingCurrency,
  finnhubMajorPriceEur,
  finnhubQuoteFromPrint,
} from "@/lib/captain/pricing/finnhub-quote-currency-shared";

describe("finnhubQuoteFromPrint", () => {
  it("keeps a London .L quote in pence and converts GBP, not the raw print", () => {
    const quote = finnhubQuoteFromPrint({
      symbol: "VOD.L",
      market: "EU",
      price: 3520,
      usdEur: 1.17,
    });
    expect(quote).toMatchObject({
      nativeCurrency: "GBX",
      priceNative: 3520,
      majorCurrency: "GBP",
      minorUnitDivisor: 100,
      priceEur: null,
    });
    if (!quote) throw new Error("expected a London quote");
    const eur = finnhubMajorPriceEur(quote, 1.17);
    expect(eur).toBeCloseTo(41.184);
    expect(eur).not.toBe(3520);
    expect(finnhubMajorPriceEur(quote, null)).toBeNull();
  });

  it("tags Zurich and the Nordic venues, and leaves other EU listings in EUR", () => {
    expect(finnhubListingCurrency("NESN.SW", "EU").nativeCurrency).toBe("CHF");
    expect(finnhubListingCurrency("ERIC.ST", "EU").nativeCurrency).toBe("SEK");
    expect(finnhubListingCurrency("NOVO.CO", "EU").nativeCurrency).toBe("DKK");
    expect(finnhubListingCurrency("EQNR.OL", "EU").nativeCurrency).toBe("NOK");
    expect(finnhubListingCurrency("XLON:VOD", "US").nativeCurrency).toBe("GBX");
    const sap = finnhubQuoteFromPrint({
      symbol: "SAP.DE",
      market: "EU",
      price: 180,
    });
    expect(sap).toMatchObject({ nativeCurrency: "EUR", priceEur: 180 });
  });

  it("converts a US print with a positive usdEur and refuses a missing one", () => {
    expect(
      finnhubQuoteFromPrint({
        symbol: "AAPL",
        market: "US",
        price: 100,
        usdEur: 0.92,
      }),
    ).toMatchObject({ nativeCurrency: "USD", priceNative: 100, priceEur: 92 });
    expect(
      finnhubQuoteFromPrint({ symbol: "AAPL", market: "US", price: 100 }),
    ).toBeNull();
  });
});
