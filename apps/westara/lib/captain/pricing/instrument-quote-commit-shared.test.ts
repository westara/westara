import { describe, expect, it } from "vitest";

import {
  holdingNativeFromVerifiedQuote,
  isCoinInstrumentForPricing,
  listingCommitFollowUpAfterUpsert,
  overlayLastPriceNative,
  parseVerifiedInstrumentQuote,
  priceCacheSymbolsForInstrument,
  quoteTestStillAppliesToListing,
  savedInstrumentMarkFromQuote,
  sharedSeedKeysForInstrument,
  shouldRekeyPriceHistoryOnListingChange,
  shouldStampHoldingAfterCommit,
  verifiedQuoteMaySeedGlobalCache,
} from "@/lib/captain/pricing/instrument-quote-commit-shared";
import { PRICE_CACHE_E2E_SOURCE } from "@/lib/captain/pricing/price-cache-source-shared";

describe("parseVerifiedInstrumentQuote", () => {
  it("accepts a complete live-test payload", () => {
    expect(
      parseVerifiedInstrumentQuote({
        priceEur: 182.4,
        source: "yfinance",
        changePct: 1.25,
        resolvedTicker: "sap.de",
        nativeCurrency: "eur",
        priceNative: 182.4,
      }),
    ).toEqual({
      priceEur: 182.4,
      source: "yfinance",
      changePct: 1.25,
      resolvedTicker: "SAP.DE",
      nativeCurrency: "EUR",
      priceNative: 182.4,
    });
  });

  it("rejects missing price or source", () => {
    expect(
      parseVerifiedInstrumentQuote({ priceEur: 10, source: "" }),
    ).toBeNull();
    expect(
      parseVerifiedInstrumentQuote({ priceEur: 0, source: "yfinance" }),
    ).toBeNull();
    expect(parseVerifiedInstrumentQuote({ source: "yfinance" })).toBeNull();
  });

  it("keeps optional fields nullable", () => {
    expect(
      parseVerifiedInstrumentQuote({
        priceEur: 10,
        source: "polygon",
      }),
    ).toEqual({
      priceEur: 10,
      source: "polygon",
      changePct: null,
      resolvedTicker: null,
      nativeCurrency: null,
      priceNative: null,
    });
  });
});

describe("priceCacheSymbolsForInstrument", () => {
  it("returns nickname only when listing matches", () => {
    expect(
      priceCacheSymbolsForInstrument({
        symbol: "AAPL",
        pricingTicker: "AAPL",
      }),
    ).toEqual(["AAPL"]);
  });

  it("includes both nickname and Price listing when they differ", () => {
    expect(
      priceCacheSymbolsForInstrument({
        symbol: "A2QL4H",
        pricingTicker: "9WY.F",
      }),
    ).toEqual(["A2QL4H", "9WY.F"]);
  });
});

describe("verifiedQuoteMaySeedGlobalCache", () => {
  it("blocks E2E stubs from the shared cache", () => {
    expect(
      verifiedQuoteMaySeedGlobalCache({
        priceEur: 100,
        source: PRICE_CACHE_E2E_SOURCE,
        changePct: 0,
        resolvedTicker: null,
        nativeCurrency: null,
        priceNative: null,
      }),
    ).toBe(false);
    expect(
      verifiedQuoteMaySeedGlobalCache({
        priceEur: 100,
        source: "yfinance",
        changePct: 0,
        resolvedTicker: null,
        nativeCurrency: null,
        priceNative: null,
      }),
    ).toBe(true);
  });
});

describe("shouldStampHoldingAfterCommit", () => {
  it("always stamps when the probe did not seed global cache", () => {
    expect(
      shouldStampHoldingAfterCommit({
        probeSeededGlobalCache: false,
        holdingLastPrice: 182,
      }),
    ).toBe(true);
  });

  it("stamps only unmarked holdings after a successful probe", () => {
    expect(
      shouldStampHoldingAfterCommit({
        probeSeededGlobalCache: true,
        holdingLastPrice: 182,
      }),
    ).toBe(false);
    expect(
      shouldStampHoldingAfterCommit({
        probeSeededGlobalCache: true,
        holdingLastPrice: 0,
      }),
    ).toBe(true);
    expect(
      shouldStampHoldingAfterCommit({
        probeSeededGlobalCache: true,
        holdingLastPrice: null,
      }),
    ).toBe(true);
  });
});

describe("shouldRekeyPriceHistoryOnListingChange", () => {
  it("rekeys when Topicus listing moves off the book nickname", () => {
    expect(
      shouldRekeyPriceHistoryOnListingChange({
        symbol: "TOI",
        assetClass: "eu_equity",
        previousPricingTicker: "TOI",
        nextPricingTicker: "60D.F",
      }),
    ).toBe(true);
  });

  it("does not rekey when the listing key is unchanged", () => {
    expect(
      shouldRekeyPriceHistoryOnListingChange({
        symbol: "TOI",
        assetClass: "eu_equity",
        previousPricingTicker: "60D.F",
        nextPricingTicker: "60D.F",
      }),
    ).toBe(false);
  });

  it("rekeys first save of a listing that is not the book symbol", () => {
    expect(
      shouldRekeyPriceHistoryOnListingChange({
        symbol: "TOI",
        assetClass: "eu_equity",
        previousPricingTicker: null,
        nextPricingTicker: "60D.F",
      }),
    ).toBe(true);
  });
});

describe("listingCommitFollowUpAfterUpsert", () => {
  it("skips a second apply when upsert already applied and holdings were not rebuilt", () => {
    expect(
      listingCommitFollowUpAfterUpsert({
        upsertAlreadyApplied: true,
        rebuiltHolding: false,
        probeSeededGlobalCache: false,
      }),
    ).toEqual({ applyCachedPrices: false, stampOnlyUnmarked: false });
  });

  it("re-applies after rebuild then stamps over a leftover nickname cache on probe miss", () => {
    expect(
      listingCommitFollowUpAfterUpsert({
        upsertAlreadyApplied: true,
        rebuiltHolding: true,
        probeSeededGlobalCache: false,
      }),
    ).toEqual({ applyCachedPrices: true, stampOnlyUnmarked: false });
  });

  it("re-applies after rebuild but only fills unmarked rows when the probe seeded cache", () => {
    expect(
      listingCommitFollowUpAfterUpsert({
        upsertAlreadyApplied: true,
        rebuiltHolding: true,
        probeSeededGlobalCache: true,
      }),
    ).toEqual({ applyCachedPrices: true, stampOnlyUnmarked: true });
  });

  it("applies when upsert did not already apply (name-only or listing without verify)", () => {
    expect(
      listingCommitFollowUpAfterUpsert({
        upsertAlreadyApplied: false,
        rebuiltHolding: false,
        probeSeededGlobalCache: false,
      }),
    ).toEqual({ applyCachedPrices: true, stampOnlyUnmarked: false });
  });
});

describe("holdingNativeFromVerifiedQuote", () => {
  it("uses priceNative only when currencies match", () => {
    const quote = {
      priceEur: 92,
      source: "yfinance",
      changePct: null,
      resolvedTicker: "AAPL",
      nativeCurrency: "USD",
      priceNative: 100,
    };
    expect(
      holdingNativeFromVerifiedQuote({
        quote,
        holdingCurrency: "USD",
        fxRateToBase: 0.92,
      }),
    ).toBe(100);
    expect(
      holdingNativeFromVerifiedQuote({
        quote,
        holdingCurrency: "EUR",
        fxRateToBase: 1,
      }),
    ).toBe(92);
  });
});

describe("overlayLastPriceNative", () => {
  it("does not keep the previous listing native on a currency mismatch", () => {
    expect(
      overlayLastPriceNative({
        stampedPrice: 41.2,
        markNative: 45,
        markCurrency: "USD",
        holdingCurrency: "EUR",
      }),
    ).toBe(41.2);
  });
});

describe("quoteTestStillAppliesToListing", () => {
  it("treats equivalent EU listing forms as the same test", () => {
    expect(quoteTestStillAppliesToListing("XETR:SAP", "SAP.DE")).toBe(true);
    expect(quoteTestStillAppliesToListing("AAPL", "MSFT")).toBe(false);
  });
});

describe("savedInstrumentMarkFromQuote", () => {
  it("stamps EUR lastPrice and optional native", () => {
    const now = new Date("2026-08-18T10:00:00.000Z");
    expect(
      savedInstrumentMarkFromQuote(
        {
          priceEur: 42,
          source: "yfinance",
          changePct: null,
          resolvedTicker: "SAP.DE",
          nativeCurrency: "EUR",
          priceNative: 42,
        },
        now,
      ),
    ).toEqual({
      lastPrice: 42,
      lastPriceNative: 42,
      nativeCurrency: "EUR",
      priceUpdatedAt: "2026-08-18T10:00:00.000Z",
    });
  });
});

describe("S0: instrument save may only seed shared rows the server vouches for", () => {
  it("coin: allowlist id → the symbol key; a household id → no shared key", () => {
    expect(
      sharedSeedKeysForInstrument({
        symbol: "ETH",
        assetClass: "bitcoin",
        pricingTicker: "ETH",
        sharedCoingeckoId: "ethereum",
        resolvedTicker: null,
      }),
    ).toEqual(["ETH"]);
    // User saved ETH with CoinGecko id "bitcoin": not the allowlist id.
    expect(
      sharedSeedKeysForInstrument({
        symbol: "ETH",
        assetClass: "bitcoin",
        pricingTicker: "ETH",
        sharedCoingeckoId: null,
        resolvedTicker: null,
      }),
    ).toEqual([]);
    // A listing key whose allowlist id differs is never written.
    expect(
      sharedSeedKeysForInstrument({
        symbol: "ETH",
        assetClass: "bitcoin",
        pricingTicker: "BTC",
        sharedCoingeckoId: "ethereum",
        resolvedTicker: null,
      }),
    ).toEqual(["ETH"]);
  });

  it("stock: only the verified listing key, never the book symbol", () => {
    expect(
      sharedSeedKeysForInstrument({
        symbol: "AAPL",
        assetClass: "us_equity",
        pricingTicker: "TSLA",
        sharedCoingeckoId: null,
        resolvedTicker: "TSLA",
      }),
    ).toEqual(["TSLA"]);
    expect(
      sharedSeedKeysForInstrument({
        symbol: "AAPL",
        assetClass: "us_equity",
        pricingTicker: "AAPL",
        sharedCoingeckoId: null,
        resolvedTicker: "AAPL",
      }),
    ).toEqual(["AAPL"]);
    // Vendor resolved a different local symbol: nothing shared.
    expect(
      sharedSeedKeysForInstrument({
        symbol: "TOI",
        assetClass: "eu_equity",
        pricingTicker: "60D.F",
        sharedCoingeckoId: null,
        resolvedTicker: "TOI",
      }),
    ).toEqual([]);
    // A WKN "listing" resolved by name search is not self-identifying.
    expect(
      sharedSeedKeysForInstrument({
        symbol: "A2QL4H",
        assetClass: "eu_equity",
        pricingTicker: "A2QL4H",
        sharedCoingeckoId: null,
        resolvedTicker: "9WY.F",
      }),
    ).toEqual([]);
    expect(isCoinInstrumentForPricing("us_equity", "BTC")).toBe(true);
    expect(isCoinInstrumentForPricing("us_equity", "ETH")).toBe(false);
  });
});
