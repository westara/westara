import { describe, expect, it } from "vitest";

import {
  dropPreBreakPriceHistory,
  listingDiffersFromHoldingSymbol,
  periodReturnFromPriceHistory,
  priceFeedCacheKey,
  priceFeedLookupSymbols,
  priceHistoryBookKeyStillInUse,
  priceHistoryLookupSymbols,
  priceHistoryStorageSymbol,
  resolveHistoryFetchSymbol,
  resolveHistoryInstrumentRef,
  resolveHoldingPriceCache,
  resolvePriceFeedMapValue,
  resolvePriceHistorySeries,
  shouldSkipHistoryBackfill,
  uniquePriceFeedLookupSymbols,
  uniquePriceHistoryLookupSymbols,
} from "@/lib/captain/pricing/price-lookup-shared";

describe("priceFeedCacheKey", () => {
  it("joins symbol and asset class", () => {
    expect(priceFeedCacheKey("SAP", "eu_equity")).toBe("SAP:eu_equity");
  });
});

describe("priceFeedLookupSymbols", () => {
  it("returns display symbol only when ticker matches", () => {
    expect(
      priceFeedLookupSymbols({
        symbol: "AAPL",
        assetClass: "us_equity",
        pricingTicker: "AAPL",
      }),
    ).toEqual(["AAPL"]);
  });

  it("includes pricing ticker when it differs", () => {
    expect(
      priceFeedLookupSymbols({
        symbol: "SAP",
        assetClass: "eu_equity",
        pricingTicker: "XETR:SAP",
      }),
    ).toEqual(["SAP", "XETR:SAP"]);
  });
});

describe("resolvePriceFeedMapValue", () => {
  it("falls back from bitcoin to legacy crypto cache key", () => {
    const map = new Map([["BTC:crypto", 54_670]]);
    expect(
      resolvePriceFeedMapValue(map, {
        symbol: "BTC",
        assetClass: "bitcoin",
        pricingTicker: "BTC",
      }),
    ).toBe(54_670);
  });

  it("falls back to pricing ticker cache row", () => {
    const map = new Map([
      ["SAP:eu_equity", 1.5],
      ["XETR:SAP:eu_equity", 2.25],
    ]);

    expect(
      resolvePriceFeedMapValue(map, {
        symbol: "SAP",
        assetClass: "eu_equity",
        pricingTicker: "XETR:SAP",
      }),
    ).toBe(1.5);

    const primaryMissing = new Map([["XETR:SAP:eu_equity", 2.25]]);
    expect(
      resolvePriceFeedMapValue(primaryMissing, {
        symbol: "SAP",
        assetClass: "eu_equity",
        pricingTicker: "XETR:SAP",
      }),
    ).toBe(2.25);
  });
});

describe("resolveHistoryInstrumentRef", () => {
  it("uses the stored listing when the query omits the ticker", () => {
    expect(
      resolveHistoryInstrumentRef({
        symbol: "TOI",
        assetClass: "eu_equity",
        queryPricingTicker: null,
        storedPricingTicker: "60D.F",
      }),
    ).toEqual({
      symbol: "TOI",
      assetClass: "eu_equity",
      pricingTicker: "60D.F",
    });
  });

  it("prefers the query listing so a just-saved ticker wins", () => {
    expect(
      resolveHistoryInstrumentRef({
        symbol: "TOI",
        assetClass: "eu_equity",
        queryPricingTicker: "60D.F",
        storedPricingTicker: "TOI",
      }).pricingTicker,
    ).toBe("60D.F");
  });

  it("keeps the stored listing when a stale query repeats the book nickname", () => {
    expect(
      resolveHistoryInstrumentRef({
        symbol: "TOI",
        assetClass: "eu_equity",
        queryPricingTicker: "TOI",
        storedPricingTicker: "60D.F",
      }).pricingTicker,
    ).toBe("60D.F");
  });
});

describe("resolveHistoryFetchSymbol", () => {
  it("prefers pricing ticker for provider fetch", () => {
    expect(
      resolveHistoryFetchSymbol({
        symbol: "SAP",
        assetClass: "eu_equity",
        pricingTicker: "XETR:SAP",
      }),
    ).toBe("XETR:SAP");
  });
});

describe("shouldSkipHistoryBackfill", () => {
  it("skips a short Frankfurt tape that already has a fresh last bar", () => {
    expect(
      shouldSkipHistoryBackfill({
        existingDays: 70,
        lastBarDate: "2026-08-18",
        today: "2026-08-18",
        targetDays: 126,
        minUsefulDays: 35,
      }),
    ).toBe(true);
  });

  it("does not skip an empty or stale listing tape", () => {
    expect(
      shouldSkipHistoryBackfill({
        existingDays: 0,
        lastBarDate: null,
        today: "2026-08-18",
        targetDays: 126,
        minUsefulDays: 35,
      }),
    ).toBe(false);
    expect(
      shouldSkipHistoryBackfill({
        existingDays: 70,
        lastBarDate: "2026-08-01",
        today: "2026-08-18",
        targetDays: 126,
        minUsefulDays: 35,
      }),
    ).toBe(false);
  });
});

describe("priceHistoryStorageSymbol", () => {
  it("stores under the listing when it is a different ticker", () => {
    expect(
      priceHistoryStorageSymbol({
        symbol: "TOI",
        assetClass: "eu_equity",
        pricingTicker: "60D.F",
      }),
    ).toBe("60D.F");
  });

  it("keeps the book symbol when listing matches", () => {
    expect(
      priceHistoryStorageSymbol({
        symbol: "AAPL",
        assetClass: "us_equity",
        pricingTicker: "AAPL",
      }),
    ).toBe("AAPL");
  });
});

describe("listingDiffersFromHoldingSymbol", () => {
  it("flags Topicus book TOI vs Frankfurt listing", () => {
    expect(
      listingDiffersFromHoldingSymbol({
        symbol: "TOI",
        assetClass: "eu_equity",
        pricingTicker: "60D.F",
      }),
    ).toBe(true);
  });
});

describe("priceHistoryLookupSymbols", () => {
  it("does not read the book symbol when the listing differs", () => {
    expect(
      priceHistoryLookupSymbols({
        symbol: "TOI",
        assetClass: "eu_equity",
        pricingTicker: "60D.F",
      }),
    ).toEqual(["60D.F"]);
  });
});

describe("uniquePriceHistoryLookupSymbols", () => {
  it("deduplicates listing keys", () => {
    expect(
      uniquePriceHistoryLookupSymbols([
        { symbol: "TOI", assetClass: "eu_equity", pricingTicker: "60D.F" },
        { symbol: "SAP", assetClass: "eu_equity", pricingTicker: "SAP.DE" },
        { symbol: "AAPL", assetClass: "us_equity", pricingTicker: "AAPL" },
      ]),
    ).toEqual(["60D.F", "SAP.DE", "AAPL"]);
  });
});

describe("dropPreBreakPriceHistory", () => {
  it("drops the pre-cliff oncology tape after a 13× jump", () => {
    const bars = [
      { date: "2026-07-28", close: 5 },
      { date: "2026-07-29", close: 65 },
      { date: "2026-07-30", close: 64 },
    ];
    expect(dropPreBreakPriceHistory(bars)).toEqual([
      { date: "2026-07-29", close: 65 },
      { date: "2026-07-30", close: 64 },
    ]);
  });

  it("refuses a period return that is only the oncology→Topicus cliff", () => {
    expect(
      periodReturnFromPriceHistory([
        { close: 5 },
        { close: 5 },
        { close: 65 },
        { close: 64 },
      ]),
    ).toBeCloseTo((64 - 65) / 65, 8);
  });

  it("returns null when the heal leaves a single bar", () => {
    expect(periodReturnFromPriceHistory([{ close: 5 }, { close: 65 }])).toBe(
      null,
    );
  });

  it("keeps a normal tape", () => {
    const bars = [
      { date: "2026-07-28", close: 61 },
      { date: "2026-07-29", close: 62.5 },
      { date: "2026-07-30", close: 62 },
    ];
    expect(dropPreBreakPriceHistory(bars)).toEqual(bars);
  });

  it("keeps an exact 4× one-day drop (crash or unadjusted 4:1 split)", () => {
    const bars = [
      { date: "2026-07-28", close: 100 },
      { date: "2026-07-29", close: 25 },
      { date: "2026-07-30", close: 24 },
    ];
    expect(dropPreBreakPriceHistory(bars)).toEqual(bars);
  });

  it("does not clip bitcoin 4× days", () => {
    const bars = [
      { date: "2026-07-28", close: 10_000 },
      { date: "2026-07-29", close: 50_000 },
      { date: "2026-07-30", close: 49_000 },
    ];
    expect(dropPreBreakPriceHistory(bars, { assetClass: "bitcoin" })).toEqual(
      bars,
    );
  });
});

describe("priceHistoryBookKeyStillInUse", () => {
  it("blocks a purge when a neighbor still stores under the book nickname", () => {
    expect(
      priceHistoryBookKeyStillInUse(
        [
          {
            symbol: "SAP",
            assetClass: "eu_equity",
            pricingTicker: "SAP.DE",
          },
          { symbol: "SAP", assetClass: "eu_equity", pricingTicker: "SAP" },
        ],
        "SAP",
        "eu_equity",
      ),
    ).toBe(true);
  });

  it("allows a purge when every instrument has a different listing", () => {
    expect(
      priceHistoryBookKeyStillInUse(
        [
          {
            symbol: "TOI",
            assetClass: "eu_equity",
            pricingTicker: "60D.F",
          },
        ],
        "TOI",
        "eu_equity",
      ),
    ).toBe(false);
  });
});

describe("resolvePriceHistorySeries", () => {
  it("uses the listing bucket and ignores a poisoned book-symbol series", () => {
    const buckets = new Map<string, number[]>([
      ["TOI:eu_equity", [5, 5, 62]],
      ["60D.F:eu_equity", [60, 61, 62]],
    ]);

    expect(
      resolvePriceHistorySeries(buckets, {
        symbol: "TOI",
        assetClass: "eu_equity",
        pricingTicker: "60D.F",
      }),
    ).toEqual([60, 61, 62]);
  });

  it("does not fall back to book-symbol history when listing differs", () => {
    const buckets = new Map<string, number[]>([["TOI:eu_equity", [5, 5, 5]]]);

    expect(
      resolvePriceHistorySeries(buckets, {
        symbol: "TOI",
        assetClass: "eu_equity",
        pricingTicker: "60D.F",
      }),
    ).toEqual([]);
  });

  it("uses pricing ticker bucket when that is the only series", () => {
    const buckets = new Map<string, number[]>([
      ["SAP:eu_equity", []],
      ["XETR:SAP:eu_equity", [100, 101, 102]],
    ]);

    expect(
      resolvePriceHistorySeries(buckets, {
        symbol: "SAP",
        assetClass: "eu_equity",
        pricingTicker: "XETR:SAP",
      }),
    ).toEqual([100, 101, 102]);
  });
});

describe("resolveHoldingPriceCache", () => {
  it("finds a Frankfurt cache row when the holding is still US-listed", () => {
    const map = new Map([["XFRA:9WY:eu_equity", 308.2]]);
    expect(
      resolveHoldingPriceCache(
        map,
        {
          symbol: "A2QL4H",
          assetClass: "us_equity",
          pricingTicker: "XFRA:9WY",
        },
        { assetClass: "eu_equity", pricingTicker: "XFRA:9WY" },
      ),
    ).toBe(308.2);
  });

  it("never reads the book-symbol row when a different listing is set", () => {
    // `TOI:us_equity` is NASDAQ TOI (oncology); the household prices Topicus.
    const map = new Map([["TOI:eu_equity", 4.1]]);
    expect(
      resolveHoldingPriceCache(
        map,
        { symbol: "TOI", assetClass: "eu_equity", pricingTicker: "60D.F" },
        { assetClass: "eu_equity", pricingTicker: "60D.F" },
      ),
    ).toBeUndefined();
    map.set("60D.F:eu_equity", 63.4);
    expect(
      resolveHoldingPriceCache(
        map,
        { symbol: "TOI", assetClass: "eu_equity", pricingTicker: "60D.F" },
        { assetClass: "eu_equity", pricingTicker: "60D.F" },
      ),
    ).toBe(63.4);
  });

  it("reads the book row when the listing equals the book symbol", () => {
    const map = new Map([["AAPL:us_equity", 200]]);
    expect(
      resolveHoldingPriceCache(
        map,
        { symbol: "AAPL", assetClass: "us_equity", pricingTicker: "aapl" },
        null,
      ),
    ).toBe(200);
  });
});

describe("uniquePriceFeedLookupSymbols", () => {
  it("deduplicates lookup symbols across instruments", () => {
    expect(
      uniquePriceFeedLookupSymbols([
        { symbol: "SAP", assetClass: "eu_equity", pricingTicker: "XETR:SAP" },
        { symbol: "AAPL", assetClass: "us_equity", pricingTicker: "AAPL" },
      ]),
    ).toEqual(["SAP", "XETR:SAP", "AAPL"]);
  });
});
