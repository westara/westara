import { describe, expect, it } from "vitest";

import {
  buildPricingRefreshPlan,
  coingeckoIdFromSource,
  coingeckoSourceTag,
  failedSymbolsForAuditLog,
  isCryptoHoldingContext,
  isHoldingPriceUnavailable,
  isVerifiedSharedCoinRow,
  resolveCoinPriceScope,
  resolveHoldingPricingRoute,
  resolveSharedCoingeckoId,
  selectCacheRowForPricingRoute,
  sharedStockFetchIdentity,
  sharedStockFetchTicker,
  shouldPurgeSharedCoinRow,
} from "@/lib/captain/pricing/crypto-pricing-route-shared";

const etoro = { accountType: "bank_portfolio", accountName: "eToro" };
const depot = { accountType: "bank_portfolio", accountName: "Comdirect Depot" };
const wallet = { accountType: "btc_exchange", accountName: "eToro · UNI" };

describe("resolveHoldingPricingRoute", () => {
  it.each([
    ["ATOM", "cosmos"],
    ["TRX", "tron"],
    ["APT", "aptos"],
    ["NEAR", "near"],
  ])(
    "eToro %s with stored type Crypto routes to CoinGecko %s",
    (symbol, id) => {
      expect(
        resolveHoldingPricingRoute({
          symbol,
          assetClass: "us_equity",
          ...etoro,
          etoroInstrumentType: "Crypto",
        }),
      ).toEqual({ kind: "coin", coingeckoId: id, scope: "shared" });
    },
  );

  it("an eToro CFD coin with stored type Crypto uses the core coin id", () => {
    expect(
      resolveHoldingPricingRoute({
        symbol: "ETH.CFD",
        assetClass: "us_equity",
        ...etoro,
        etoroInstrumentType: "Crypto",
      }),
    ).toEqual({ kind: "coin", coingeckoId: "ethereum", scope: "shared" });
  });

  it.each([
    ["LINK", "chainlink"],
    ["LTC", "litecoin"],
    ["ETH", "ethereum"],
    ["ADA", "cardano"],
  ])(
    "eToro CSV %s (us_equity, no ISIN, no CoinGecko id) routes to %s",
    (symbol, id) => {
      expect(
        resolveHoldingPricingRoute({
          symbol,
          assetClass: "us_equity",
          ...etoro,
          instrumentIsin: null,
          instrumentCoingeckoId: null,
          pricingTicker: symbol,
          etoroInstrumentType: null,
        }),
      ).toEqual({ kind: "coin", coingeckoId: id, scope: "shared" });
    },
  );

  it("a connected eToro account uses the coin ticker without a stored type", () => {
    expect(
      resolveHoldingPricingRoute({
        symbol: "LINK",
        assetClass: "us_equity",
        accountType: "bank_portfolio",
        accountName: "Depot",
        etoroConnected: true,
        instrumentIsin: null,
        instrumentCoingeckoId: null,
      }),
    ).toEqual({ kind: "coin", coingeckoId: "chainlink", scope: "shared" });
  });

  it("an ISIN or a stock pricing ticker is never a coin", () => {
    expect(
      resolveHoldingPricingRoute({
        symbol: "ATOM",
        assetClass: "us_equity",
        ...etoro,
        etoroInstrumentType: "Crypto",
        instrumentCoingeckoId: "cosmos",
        instrumentIsin: "US0378331005",
      }),
    ).toEqual({ kind: "stock" });
    expect(
      resolveHoldingPricingRoute({
        symbol: "SOL",
        assetClass: "other",
        ...etoro,
        etoroConnected: true,
        instrumentCoingeckoId: "solana",
        pricingTicker: "NYSE:SOL",
      }),
    ).toEqual({ kind: "stock" });
  });

  it.each(["LTC", "BCH", "LINK", "ATOM", "NEAR", "ETH"])(
    "%s on a normal depot stays a stock (no bare-symbol CoinGecko routing)",
    (symbol) => {
      expect(
        resolveHoldingPricingRoute({
          symbol,
          assetClass: "us_equity",
          ...depot,
        }),
      ).toEqual({ kind: "stock" });
    },
  );

  it("a connected account prices ATOM as the coin, with or without a stored type", () => {
    expect(
      resolveHoldingPricingRoute({
        symbol: "ATOM",
        assetClass: "us_equity",
        ...depot,
        etoroConnected: true,
      }),
    ).toEqual({ kind: "coin", coingeckoId: "cosmos", scope: "shared" });
    expect(
      resolveHoldingPricingRoute({
        symbol: "ATOM",
        assetClass: "us_equity",
        ...depot,
        etoroConnected: true,
        etoroInstrumentType: "Crypto",
      }),
    ).toEqual({ kind: "coin", coingeckoId: "cosmos", scope: "shared" });
  });

  it("an eToro SOL or ATOM stock keeps the stock mark, not the coin mark", () => {
    const rows = new Map([
      ["SOL:us_equity", { source: "yahoo", price: 2 }],
      ["SOL:bitcoin", { source: "coingecko:solana", price: 130 }],
      ["ATOM:us_equity", { source: "yahoo", price: 3.86 }],
      ["ATOM:bitcoin", { source: "coingecko:cosmos", price: 1.558 }],
    ]);
    const solIsin = resolveHoldingPricingRoute({
      symbol: "SOL",
      assetClass: "us_equity",
      ...etoro,
      instrumentIsin: "US75971T3014",
      instrumentCoingeckoId: "solana",
    });
    const solListing = resolveHoldingPricingRoute({
      symbol: "SOL",
      assetClass: "other",
      ...etoro,
      pricingTicker: "NYSE:SOL",
      instrumentCoingeckoId: "solana",
    });
    const atom = resolveHoldingPricingRoute({
      symbol: "ATOM",
      assetClass: "us_equity",
      ...etoro,
      etoroConnected: true,
      instrumentIsin: "US03615P1021",
    });
    expect(solIsin).toEqual({ kind: "stock" });
    expect(solListing).toEqual({ kind: "stock" });
    expect(atom).toEqual({ kind: "stock" });
    expect(
      selectCacheRowForPricingRoute({
        route: solIsin,
        symbol: "SOL",
        cacheRowsByKey: rows,
        resolveStockRow: () => rows.get("SOL:us_equity"),
      })?.price,
    ).toBe(2);
    expect(
      selectCacheRowForPricingRoute({
        route: solListing,
        symbol: "SOL",
        cacheRowsByKey: rows,
        resolveStockRow: () => rows.get("SOL:us_equity"),
      })?.price,
    ).toBe(2);
    expect(
      selectCacheRowForPricingRoute({
        route: atom,
        symbol: "ATOM",
        cacheRowsByKey: rows,
        resolveStockRow: () => rows.get("ATOM:us_equity"),
      })?.price,
    ).toBe(3.86);
  });

  it("a real stock on eToro stays a stock", () => {
    expect(
      resolveHoldingPricingRoute({
        symbol: "AAPL",
        assetClass: "us_equity",
        ...etoro,
      }),
    ).toEqual({ kind: "stock" });
  });

  it("any symbol on a crypto account is a coin; unknown coins are unavailable", () => {
    expect(
      resolveHoldingPricingRoute({
        symbol: "UNI",
        assetClass: "us_equity",
        ...wallet,
      }),
    ).toEqual({ kind: "coin", coingeckoId: "uniswap", scope: "shared" });
    expect(
      resolveHoldingPricingRoute({
        symbol: "MKR",
        assetClass: "us_equity",
        ...wallet,
      }),
    ).toEqual({ kind: "coin_unavailable" });
    expect(
      isHoldingPriceUnavailable({
        symbol: "MKR",
        assetClass: "us_equity",
        ...etoro,
      }),
    ).toBe(true);
    expect(
      isHoldingPriceUnavailable({
        symbol: "MKR",
        assetClass: "us_equity",
        ...etoro,
        etoroInstrumentType: "Crypto",
      }),
    ).toBe(true);
    expect(
      isHoldingPriceUnavailable({
        symbol: "MKR",
        assetClass: "us_equity",
        ...depot,
      }),
    ).toBe(false);
    expect(
      isHoldingPriceUnavailable({
        symbol: "MKR",
        assetClass: "us_equity",
        accountType: "bank_portfolio",
        accountName: "Depot",
        etoroConnected: true,
      }),
    ).toBe(true);
    expect(
      isHoldingPriceUnavailable({
        symbol: "LTC",
        assetClass: "us_equity",
        accountName: "eToro",
        accountType: "bank_portfolio",
        etoroConnected: true,
        instrumentIsin: "US5021751020",
      }),
    ).toBe(false);
  });

  it("an explicit instrument CoinGecko id wins and marks the holding as crypto", () => {
    expect(
      resolveHoldingPricingRoute({
        symbol: "PEPE",
        assetClass: "us_equity",
        ...depot,
        instrumentCoingeckoId: "pepe",
      }),
      // PEPE is not on the allowlist: the household's own id prices only its
      // own holdings (never a shared row).
    ).toEqual({ kind: "coin", coingeckoId: "pepe", scope: "household" });
  });

  it("BTC stays on CoinGecko bitcoin; cash is never crypto", () => {
    expect(
      resolveHoldingPricingRoute({
        symbol: "BTC",
        assetClass: "bitcoin",
        ...depot,
      }),
    ).toEqual({ kind: "coin", coingeckoId: "bitcoin", scope: "shared" });
    expect(
      isCryptoHoldingContext({ symbol: "EUR", assetClass: "cash", ...wallet }),
    ).toBe(false);
  });
});

describe("selectCacheRowForPricingRoute (apply guard)", () => {
  const rows = new Map([
    ["ATOM:us_equity", { source: "yahoo", price: 3.86 }],
    ["ATOM:bitcoin", { source: "coingecko:cosmos", price: 1.558 }],
    ["LTC:us_equity", { source: "coingecko", price: 59.33 }],
  ]);

  it("a coin takes only the CoinGecko coin row", () => {
    expect(
      selectCacheRowForPricingRoute({
        route: { kind: "coin", coingeckoId: "cosmos", scope: "shared" },
        symbol: "ATOM",
        cacheRowsByKey: rows,
        resolveStockRow: () => rows.get("ATOM:us_equity"),
      })?.price,
    ).toBe(1.558);
    expect(
      selectCacheRowForPricingRoute({
        route: { kind: "coin", coingeckoId: "tron", scope: "shared" },
        symbol: "TRX",
        cacheRowsByKey: new Map([["TRX:us_equity", { source: "yahoo" }]]),
        resolveStockRow: () => ({ source: "yahoo" }),
      }),
    ).toBeUndefined();
  });

  it("a stock never takes a CoinGecko row; unavailable takes nothing", () => {
    expect(
      selectCacheRowForPricingRoute({
        route: { kind: "stock" },
        symbol: "LTC",
        cacheRowsByKey: rows,
        resolveStockRow: () => rows.get("LTC:us_equity"),
      }),
    ).toBeUndefined();
    expect(
      selectCacheRowForPricingRoute({
        route: { kind: "coin_unavailable" },
        symbol: "ATOM",
        cacheRowsByKey: rows,
        resolveStockRow: () => rows.get("ATOM:us_equity"),
      }),
    ).toBeUndefined();
  });
});

describe("buildPricingRefreshPlan", () => {
  it("splits same-ticker coin and stock holders and keeps name/cost hints", () => {
    const plan = buildPricingRefreshPlan([
      {
        symbol: "ATOM",
        assetClass: "us_equity",
        ...etoro,
        etoroInstrumentType: "Crypto",
        name: "ATOM/USD",
        avgCost: "1.75",
        currency: "USD",
      },
      {
        symbol: "ATOM",
        assetClass: "us_equity",
        ...depot,
        name: "Atomera Inc",
        avgCost: "4.36",
        currency: "USD",
      },
      {
        symbol: "MKR",
        assetClass: "us_equity",
        ...etoro,
        etoroInstrumentType: "Crypto",
        name: "MKR/USD",
      },
      { symbol: "EUR", assetClass: "cash", ...depot },
    ]);
    expect(plan.keys).toEqual([
      { symbol: "ATOM", assetClass: "bitcoin" },
      { symbol: "ATOM", assetClass: "us_equity" },
    ]);
    expect(plan.hintsByKey.get("ATOM:bitcoin")).toMatchObject({
      coingeckoId: "cosmos",
      name: "ATOM/USD",
      avgCostNative: 1.75,
      avgCostCurrency: "USD",
    });
    expect(plan.hintsByKey.get("ATOM:us_equity")).toMatchObject({
      coingeckoId: null,
      name: "Atomera Inc",
      avgCostNative: 4.36,
    });
    expect(plan.unavailableSymbols).toEqual(["MKR"]);
  });
});

describe("S0: a household's CoinGecko id never decides a shared row", () => {
  it("allowlist id is shared; a different user id is household-only", () => {
    expect(resolveCoinPriceScope("ETH", null)).toEqual({
      coingeckoId: "ethereum",
      scope: "shared",
    });
    expect(resolveCoinPriceScope("ETH", " Ethereum ")).toEqual({
      coingeckoId: "ethereum",
      scope: "shared",
    });
    expect(resolveCoinPriceScope("ETH", "bitcoin")).toEqual({
      coingeckoId: "bitcoin",
      scope: "household",
    });
    expect(resolveCoinPriceScope("PEPE", "pepe")).toEqual({
      coingeckoId: "pepe",
      scope: "household",
    });
    expect(resolveCoinPriceScope("MKR", null)).toBeNull();
    expect(resolveSharedCoingeckoId("ETH")).toBe("ethereum");
    expect(resolveSharedCoingeckoId("PEPE")).toBeNull();
  });

  it.each([
    ["A then B", false],
    ["B then A", true],
  ])("refresh plan: shared ETH key uses the allowlist id (%s)", (_l, rev) => {
    const a = {
      userId: "u-a",
      symbol: "ETH",
      assetClass: "bitcoin",
      ...depot,
      instrumentCoingeckoId: "bitcoin",
    };
    const b = { userId: "u-b", symbol: "ETH", assetClass: "bitcoin", ...depot };
    const plan = buildPricingRefreshPlan(rev ? [b, a] : [a, b]);
    expect(plan.keys).toEqual([{ symbol: "ETH", assetClass: "bitcoin" }]);
    expect(plan.hintsByKey.get("ETH:bitcoin")?.coingeckoId).toBe("ethereum");
    expect(plan.householdCoins).toEqual([
      { userId: "u-a", symbol: "ETH", coingeckoId: "bitcoin" },
    ]);
  });

  it.each([
    ["A then B", false],
    ["B then A", true],
  ])(
    "refresh plan: a listing is its own key, never the book key (%s)",
    (_l, rev) => {
      const a = {
        userId: "u-a",
        symbol: "AAPL",
        assetClass: "us_equity",
        ...depot,
        pricingTicker: "TSLA",
      };
      const b = {
        userId: "u-b",
        symbol: "AAPL",
        assetClass: "us_equity",
        ...depot,
        pricingTicker: null,
      };
      const plan = buildPricingRefreshPlan(rev ? [b, a] : [a, b]);
      expect(
        new Set(plan.keys.map((k) => `${k.symbol}:${k.assetClass}`)),
      ).toEqual(new Set(["AAPL:us_equity", "TSLA:us_equity"]));
      // Fetch identity = f(key): bare symbols go to the router's symbol path
      // (server catalog + sync), never a household's ticker.
      expect(plan.hintsByKey.get("AAPL:us_equity")?.pricingTicker).toBeNull();
      expect(plan.hintsByKey.get("TSLA:us_equity")?.pricingTicker).toBeNull();
    },
  );

  it.each([
    ["book holder first", false],
    ["listing household first", true],
  ])(
    "F2: the fetch ticker of a shared stock key does not depend on row order (%s)",
    (_l, rev) => {
      // A holds book SAP (no listing). B holds "SAP AG" with listing SAP, so
      // both map to the key SAP:eu_equity. Before: [SAP, null] by row order.
      const a = {
        userId: "u-a",
        symbol: "SAP",
        assetClass: "eu_equity",
        ...depot,
        pricingTicker: null,
      };
      const b = {
        userId: "u-b",
        symbol: "SAP AG",
        assetClass: "eu_equity",
        ...depot,
        pricingTicker: "SAP",
      };
      const plan = buildPricingRefreshPlan(rev ? [b, a] : [a, b]);
      expect(plan.keys).toEqual([{ symbol: "SAP", assetClass: "eu_equity" }]);
      // Same in both orders (before: [SAP, null] by row order).
      expect(plan.hintsByKey.get("SAP:eu_equity")?.pricingTicker).toBeNull();
    },
  );

  it("F2 / L-1: the shared fetch identity is a pure function of the key", () => {
    // Venue / suffix listings: fetched as themselves.
    expect(sharedStockFetchIdentity("60D.F")).toEqual({
      pricingTicker: "60D.F",
      wkn: null,
      isin: null,
    });
    expect(sharedStockFetchTicker("XFRA:9WY")).toBe("XFRA:9WY");
    // WKN / ISIN keys: listing + server identifier (catalog / search).
    expect(sharedStockFetchIdentity("A2QL4H")).toEqual({
      pricingTicker: "A2QL4H",
      wkn: "A2QL4H",
      isin: null,
    });
    expect(sharedStockFetchIdentity("US0378331005")).toEqual({
      pricingTicker: "US0378331005",
      wkn: null,
      isin: "US0378331005",
    });
    // Bare symbols: router symbol path (server catalog pin for eu/etf, e.g.
    // etf-class TOI → 60D.F, as before the fix; Quality S3 F2-etf).
    expect(sharedStockFetchTicker("AAPL")).toBeNull();
    expect(sharedStockFetchTicker("TOI")).toBeNull();
    expect(sharedStockFetchTicker("  ")).toBeNull();
  });

  it("apply: a household-scoped coin never reads the shared row", () => {
    const rows = new Map([
      ["ETH:bitcoin", { source: "coingecko:ethereum", price: 2_480 }],
    ]);
    expect(
      selectCacheRowForPricingRoute({
        route: { kind: "coin", coingeckoId: "bitcoin", scope: "household" },
        symbol: "ETH",
        cacheRowsByKey: rows,
        resolveStockRow: () => undefined,
      }),
    ).toBeUndefined();
  });

  it("apply: an untagged or wrong-tag coin row is not verified", () => {
    const route = {
      kind: "coin" as const,
      coingeckoId: "ethereum",
      scope: "shared" as const,
    };
    for (const source of ["coingecko", "coingecko:bitcoin"]) {
      expect(
        selectCacheRowForPricingRoute({
          route,
          symbol: "ETH",
          cacheRowsByKey: new Map([["ETH:bitcoin", { source, price: 60_500 }]]),
          resolveStockRow: () => undefined,
        }),
      ).toBeUndefined();
    }
    expect(coingeckoSourceTag("Ethereum")).toBe("coingecko:ethereum");
    expect(coingeckoIdFromSource("coingecko:ethereum")).toBe("ethereum");
    expect(coingeckoIdFromSource("coingecko")).toBeNull();
    expect(
      isVerifiedSharedCoinRow({ source: "coingecko:ethereum" }, "ETH"),
    ).toBe(true);
  });

  it("cleanup rule: purge every untagged coingecko row and wrong tags", () => {
    expect(
      shouldPurgeSharedCoinRow({ symbol: "PEPE", source: "coingecko" }),
    ).toBe(true);
    expect(
      shouldPurgeSharedCoinRow({ symbol: "ETH", source: "coingecko:bitcoin" }),
    ).toBe(true);
    expect(
      shouldPurgeSharedCoinRow({ symbol: "ETH", source: "coingecko:ethereum" }),
    ).toBe(false);
    expect(
      shouldPurgeSharedCoinRow({ symbol: "ETH", source: "coingecko" }),
    ).toBe(true);
    expect(
      shouldPurgeSharedCoinRow({ symbol: "BTC.CFD", source: "coingecko" }),
    ).toBe(true);
    expect(shouldPurgeSharedCoinRow({ symbol: "PEPE", source: "yahoo" })).toBe(
      false,
    );
    expect(
      shouldPurgeSharedCoinRow({ symbol: "BTCB2", source: "xbt.live" }),
    ).toBe(false);
    expect(
      shouldPurgeSharedCoinRow({
        symbol: "BTCB2",
        source: "coingecko:bitcoin",
      }),
    ).toBe(true);
  });

  it("routes BTCB2 to the xbt.live reference and leaves eToro XBT on Bitcoin", () => {
    expect(
      resolveHoldingPricingRoute({
        symbol: "BTCB2",
        assetClass: "us_equity",
        ...depot,
      }),
    ).toEqual({ kind: "xbt_live" });
    expect(
      resolveHoldingPricingRoute({
        symbol: "BTCB2",
        assetClass: "bitcoin",
        instrumentCoingeckoId: "bitcoin",
        ...depot,
      }),
    ).toEqual({ kind: "xbt_live" });
    expect(
      resolveHoldingPricingRoute({
        symbol: "XBT",
        assetClass: "bitcoin",
        ...etoro,
      }).kind,
    ).toBe("coin");
    const row = { source: "xbt.live", price: 260 };
    expect(
      selectCacheRowForPricingRoute({
        route: { kind: "xbt_live" },
        symbol: "BIP110",
        cacheRowsByKey: new Map([["BTCB2:bitcoin", row]]),
        resolveStockRow: () => ({ source: "coingecko:bitcoin", price: 80_000 }),
      }),
    ).toBe(row);
    expect(
      isVerifiedSharedCoinRow({ source: "coingecko:bitcoin" }, "BTCB2"),
    ).toBe(false);
    const plan = buildPricingRefreshPlan([
      {
        symbol: "BIP110",
        assetClass: "us_equity",
        accountType: "bank_portfolio",
      },
    ]);
    expect(plan.keys).toEqual([{ symbol: "BTCB2", assetClass: "bitcoin" }]);
  });
});

describe("failedSymbolsForAuditLog", () => {
  it("keeps quotable stock keys and coin keys, and counts the rest", () => {
    expect(
      failedSymbolsForAuditLog([
        "AAPL:us_equity",
        "Mein geheimes Depot:eu_equity",
        "ETH:bitcoin",
        "BTC.CFD:bitcoin",
        "60D.F:eu_equity",
        "not a ticker",
      ]),
    ).toEqual([
      "60D.F:eu_equity",
      "AAPL:us_equity",
      "BTC.CFD:bitcoin",
      "ETH:bitcoin",
      "<2 non-ticker keys>",
    ]);
  });
});
