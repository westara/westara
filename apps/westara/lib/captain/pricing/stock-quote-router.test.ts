import { afterEach, describe, expect, it, vi } from "vitest";

import { sharedKeyQuoteTickerCandidates } from "@/lib/captain/pricing/pricing-ticker-shared";
import {
  fetchRoutedStockQuoteEur,
  quoteUsedFallbackUsdRate,
  resolveStockPricingTicker,
} from "@/lib/captain/pricing/stock-quote-router";

const polygonCalls = vi.hoisted(() => [] as string[]);

vi.mock("@/lib/captain/pricing/yahoo-search-client", () => ({
  resolveTickerViaYahooSearch: vi.fn(),
}));
vi.mock("@/lib/captain/pricing/openfigi-client", () => ({
  resolveOpenFigiListing: vi.fn(async () => null),
}));
vi.mock("@/lib/captain/pricing/yfinance-client", () => ({
  fetchYfinanceQuote: vi.fn(async () => null),
}));
vi.mock("@/lib/captain/pricing/polygon-client", () => ({
  fetchPolygonQuote: vi.fn(async (ticker: string) => {
    polygonCalls.push(ticker);
    return null;
  }),
  fetchPolygonUsdEur: vi.fn(async () => null),
}));
vi.mock("@/lib/captain/pricing/finnhub-client", () => ({
  fetchFinnhubQuote: vi.fn(async () => null),
}));

import { resolveTickerViaYahooSearch } from "@/lib/captain/pricing/yahoo-search-client";

const mockedSearch = vi.mocked(resolveTickerViaYahooSearch);

describe("fetchRoutedStockQuoteEur shared key", () => {
  afterEach(() => {
    polygonCalls.length = 0;
  });

  it("drives sharedKeyQuoteTickerCandidates, including the EU exchange fallback", async () => {
    const expected = sharedKeyQuoteTickerCandidates({
      keySymbol: "60D.F",
      assetClass: "eu_equity",
      resolvedTicker: "60D.F",
    });
    await fetchRoutedStockQuoteEur({
      symbol: "60D.F",
      assetClass: "eu_equity",
      pricingTicker: "60D.F",
      sharedKey: true,
      name: null,
      usdEur: 0.9,
      creds: {
        polygonApiKey: "test-key",
        finnhubApiKey: null,
        coingeckoApiKey: null,
        alphaVantageApiKey: null,
        eurUsdFallback: 1.13,
        userKeysAllowed: false,
        sources: {
          polygon: "env",
          finnhub: "none",
          coingecko: "free",
          alphaVantage: "none",
        },
      },
    });
    expect(expected.polygon.length).toBeGreaterThan(2);
    expect(polygonCalls).toEqual(expected.polygon);
    expect(polygonCalls).not.toContain("60D");
  });
});

describe("resolveStockPricingTicker", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("does not return venue-prefixed WKN tickers when lookup fails", async () => {
    mockedSearch.mockResolvedValue(null);

    const resolved = await resolveStockPricingTicker({
      symbol: "ZZZZZZ",
      assetClass: "eu_equity",
      pricingTicker: "XETR:ZZZZZZ",
      wkn: "ZZZZZZ",
      name: "",
    });

    expect(resolved).toBeNull();
    expect(mockedSearch).toHaveBeenCalled();
  });

  it("uses the Occidental catalog listing instead of XETR:WKN", async () => {
    const resolved = await resolveStockPricingTicker({
      symbol: "851921",
      assetClass: "eu_equity",
      pricingTicker: "XETR:851921",
      wkn: "851921",
      name: "Occidental Petroleum",
    });

    expect(resolved).toBe("OPC.HM");
    expect(mockedSearch).not.toHaveBeenCalled();
  });

  it("keeps a concrete digit-leading Frankfurt listing and skips WKN search", async () => {
    const resolved = await resolveStockPricingTicker({
      symbol: "A2QL4H",
      assetClass: "eu_equity",
      pricingTicker: "XFRA:9WY",
      wkn: "A2QL4H",
      name: "TEXAS PAC.LD CORP. DL-,01",
    });

    expect(resolved).toBe("XFRA:9WY");
    expect(mockedSearch).not.toHaveBeenCalled();
  });

  it("uses the WKN catalog when the listing is still WKN-shaped", async () => {
    const resolved = await resolveStockPricingTicker({
      symbol: "A2QL4H",
      assetClass: "eu_equity",
      pricingTicker: "XETR:A2QL4H",
      wkn: "A2QL4H",
      name: "TEXAS PAC.LD CORP. DL-,01",
    });

    expect(resolved).toBe("9WY.F");
    expect(mockedSearch).not.toHaveBeenCalled();
  });

  it("resolves EU listings from instrument name when WKN search fails", async () => {
    mockedSearch.mockImplementation(async (query) => {
      if (query === "851921") return null;
      if (query === "Occidental Petroleum") {
        return {
          symbol: "OPC.HM",
          pricingTicker: "OPC.HM",
          name: "Occidental Petroleum Corp",
          exchange: "HAM",
          isEu: true,
          currency: "EUR",
        };
      }
      return null;
    });

    const resolved = await resolveStockPricingTicker({
      symbol: "851921",
      assetClass: "eu_equity",
      pricingTicker: "",
      wkn: "851921",
      name: "Occidental Petroleum",
    });

    expect(resolved).toBe("OPC.HM");
    expect(mockedSearch).not.toHaveBeenCalled();
  });
});

describe("quoteUsedFallbackUsdRate", () => {
  it("drops USD conversions, keeps Finnhub EUR, and keeps a Yahoo GBP quote", () => {
    expect(
      quoteUsedFallbackUsdRate(
        { source: "polygon", nativeCurrency: "USD" },
        true,
      ),
    ).toBe(true);
    expect(
      quoteUsedFallbackUsdRate(
        { source: "finnhub", nativeCurrency: "EUR" },
        true,
      ),
    ).toBe(false);
    expect(
      quoteUsedFallbackUsdRate(
        { source: "finnhub", nativeCurrency: "GBX" },
        true,
      ),
    ).toBe(false);
    expect(
      quoteUsedFallbackUsdRate(
        { source: "finnhub", nativeCurrency: "USD" },
        true,
      ),
    ).toBe(true);
    expect(
      quoteUsedFallbackUsdRate(
        { source: "yfinance_fx", nativeCurrency: "GBP" },
        true,
      ),
    ).toBe(false);
    expect(
      quoteUsedFallbackUsdRate(
        { source: "yfinance_fx", nativeCurrency: "USD" },
        true,
      ),
    ).toBe(true);
    expect(
      quoteUsedFallbackUsdRate(
        { source: "polygon", nativeCurrency: "USD" },
        false,
      ),
    ).toBe(false);
  });
});
