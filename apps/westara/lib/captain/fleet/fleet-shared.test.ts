import { describe, expect, it } from "vitest";

import { mergeConsolidationMarker } from "@/lib/captain/fleet/fleet-consolidation-shared";
import { shouldRetainNeedsFeedFilter } from "@/lib/captain/fleet/fleet-filter-collapsible-shared";
import {
  applyHoldingNicknameToFleetRows,
  applySavedInstrumentToFleetRows,
  countFleetRowsNeedingFeed,
  type FleetRow,
  filterFleetRows,
  fleetBitcoinChainLabel,
  fleetBitcoinQuantityCaption,
  fleetBitcoinSleeveTitle,
  fleetInstrumentIdentifierLine,
  fleetPositionHeaderMeta,
  fleetPositionSnapshotSubtitle,
  fleetPositionTitle,
  fleetQuoteAttention,
  fleetRowsMembershipKey,
  mergeFleetRowsById,
  parseFleetNeedsFeedFromParams,
  parseFleetPreciousMetalFromParams,
  parseFleetViewMode,
  partitionFleetRows,
  resolveFleetAvgCostDisplay,
  resolveFleetRowAsOfDate,
  resolveFleetSleeveTab,
  sumFleetMarketValue,
  sumFleetQuantity,
} from "@/lib/captain/fleet/fleet-shared";

function sampleFleetRow(overrides: Partial<FleetRow> = {}): FleetRow {
  return {
    id: "holding-1",
    symbol: "AAPL",
    name: "Apple",
    accountId: "acct-1",
    accountName: "Broker",
    accountColor: null,
    ownerLabel: null,
    assetClass: "us_equity",
    currency: "USD",
    quantity: 10,
    avgCost: 100,
    costBasis: 1000,
    lastPrice: 110,
    marketValue: 1100,
    unrealizedPnl: 100,
    unrealizedPct: 10,
    sharePnl: 10,
    lastPurchaseDate: "2026-01-15",
    dayChangePct: 1.25,
    weightPct: 50,
    sector: null,
    roic: null,
    ev: null,
    ebitda: null,
    notes: null,
    momentum: {
      score: null,
      signal: null,
      rsi14: null,
      macd: null,
      macdSignal: null,
      strength52w: null,
    },
    sparklineCloses: [],
    pricingTicker: "AAPL",
    instrumentIsin: null,
    instrumentWkn: null,
    priceFeedStatus: "live",
    priceUpdatedAt: "2026-06-30T12:00:00.000Z",
    ...overrides,
  };
}

describe("resolveFleetRowAsOfDate", () => {
  it("prefers cash activity (opening_balance) over buy for cash rows", () => {
    expect(
      resolveFleetRowAsOfDate({
        assetClass: "cash",
        lastBuyDate: null,
        lastCashActivityDate: "2026-03-31",
      }),
    ).toBe("2026-03-31");
  });

  it("uses last buy for equities even when cash activity exists", () => {
    expect(
      resolveFleetRowAsOfDate({
        assetClass: "us_equity",
        lastBuyDate: "2026-01-15",
        lastCashActivityDate: "2026-03-31",
      }),
    ).toBe("2026-01-15");
  });

  it("falls back to buy for cash when no cash activity", () => {
    expect(
      resolveFleetRowAsOfDate({
        assetClass: "cash",
        lastBuyDate: "2025-12-01",
        lastCashActivityDate: null,
      }),
    ).toBe("2025-12-01");
  });
});

describe("fleetPositionTitle", () => {
  it("prefers holding name and builds header meta with ticker", () => {
    const row = sampleFleetRow({
      symbol: "AAPL",
      name: "Apple Inc.",
      accountName: "Broker",
      sector: "Technology",
    });
    expect(fleetPositionTitle(row)).toBe("Apple Inc.");
    expect(fleetPositionHeaderMeta(row)).toBe("AAPL · Broker · Technology");
  });

  it("omits duplicate ticker when name matches symbol", () => {
    const row = sampleFleetRow({
      symbol: "EUR",
      name: "EUR",
      accountName: "Cash",
      pricingTicker: null,
      sector: null,
    });
    expect(fleetPositionTitle(row)).toBe("EUR");
    expect(fleetPositionHeaderMeta(row)).toBe("Cash");
  });

  it("shows ETH not ETH.CFD in header meta", () => {
    const row = sampleFleetRow({
      symbol: "ETH.CFD",
      name: "Ethereum CFD",
      accountName: "eToro",
      pricingTicker: "ETH",
      sector: null,
    });
    expect(fleetPositionTitle(row)).toBe("Ethereum CFD");
    expect(fleetPositionHeaderMeta(row)).toBe("ETH · eToro");
  });

  it("shows BTC not BTC.CFD in header meta", () => {
    const row = sampleFleetRow({
      symbol: "BTC.CFD",
      name: "Bitcoin CFD",
      accountName: "eToro",
      pricingTicker: "BTC",
      sector: null,
    });
    expect(fleetPositionTitle(row)).toBe("Bitcoin CFD");
    expect(fleetPositionHeaderMeta(row)).toBe("Bitcoin BTC · eToro");
    expect(fleetPositionSnapshotSubtitle(row)).toBe(
      "Bitcoin CFD · Bitcoin BTC",
    );
  });

  it("names the sleeve from the coins that are in it", () => {
    const labels = {
      btc: "Bitcoin BTC",
      xbt: "Bitcoin XBT",
      both: "Bitcoin",
    };
    expect(
      fleetBitcoinSleeveTitle({ hasBtc: true, hasXbt: false, ...labels }),
    ).toBe("Bitcoin BTC");
    expect(
      fleetBitcoinSleeveTitle({ hasBtc: false, hasXbt: true, ...labels }),
    ).toBe("Bitcoin XBT");
    expect(
      fleetBitcoinSleeveTitle({ hasBtc: true, hasXbt: true, ...labels }),
    ).toBe("Bitcoin");
    expect(
      fleetBitcoinSleeveTitle({ hasBtc: false, hasXbt: false, ...labels }),
    ).toBe("Bitcoin BTC");
  });

  it("names SHA-256 under a BTC ticker and BLAKE2b under BTCB2", () => {
    const btc = sampleFleetRow({
      symbol: "BTC",
      name: "BTC",
      accountName: "Wallet",
      pricingTicker: null,
      sector: null,
    });
    const xbtTicker = sampleFleetRow({
      symbol: "XBT",
      name: "XBT",
      accountName: "eToro",
      pricingTicker: null,
      sector: null,
    });
    const fork = sampleFleetRow({
      symbol: "BTCB2",
      name: "XBT*",
      accountName: "Wallet",
      pricingTicker: null,
      sector: null,
    });
    expect(fleetBitcoinChainLabel("BTC")).toBe("SHA-256");
    expect(fleetBitcoinChainLabel("XBT")).toBe("SHA-256");
    expect(fleetBitcoinChainLabel("BTCB2")).toBe("BLAKE2b");
    expect(fleetBitcoinChainLabel("AAPL")).toBeNull();
    expect(fleetPositionTitle(btc)).toBe("Bitcoin BTC");
    expect(fleetPositionSnapshotSubtitle(btc)).toBe("Bitcoin BTC");
    expect(fleetPositionHeaderMeta(btc)).toBe("Bitcoin BTC · Wallet");
    expect(fleetPositionTitle(xbtTicker)).toBe("Bitcoin BTC");
    expect(fleetPositionSnapshotSubtitle(xbtTicker)).toBe("Bitcoin BTC");
    expect(fleetPositionHeaderMeta(xbtTicker)).toBe("Bitcoin BTC · eToro");
    expect(fleetPositionTitle(fork)).toBe("Bitcoin XBT");
    expect(fleetPositionSnapshotSubtitle(fork)).toBe("Bitcoin XBT");
    expect(fleetPositionHeaderMeta(fork)).toBe("Bitcoin XBT · Wallet");
  });

  it("rewrites a ticker stored under the other coin and keeps a nickname", () => {
    const forkNamedBtc = sampleFleetRow({
      symbol: "BTCB2",
      name: "BTC",
      accountName: "Wallet",
      pricingTicker: null,
      sector: null,
    });
    const forkNamedBip = sampleFleetRow({
      symbol: "BTCB2",
      name: "BIP110",
      accountName: "Wallet",
      pricingTicker: null,
      sector: null,
    });
    const btcNamedXbt = sampleFleetRow({
      symbol: "BTC",
      name: "XBT",
      accountName: "Wallet",
      pricingTicker: null,
      sector: null,
    });
    const nick = sampleFleetRow({
      symbol: "BTCB2",
      name: "Cold storage",
      accountName: "Wallet",
      pricingTicker: null,
      sector: null,
    });
    expect(fleetPositionTitle(forkNamedBtc)).toBe("Bitcoin XBT");
    expect(fleetPositionSnapshotSubtitle(forkNamedBtc)).toBe("Bitcoin XBT");
    expect(fleetPositionTitle(forkNamedBip)).toBe("Bitcoin XBT");
    expect(fleetPositionSnapshotSubtitle(forkNamedBip)).toBe("Bitcoin XBT");
    expect(fleetPositionTitle(btcNamedXbt)).toBe("Bitcoin BTC");
    expect(fleetPositionSnapshotSubtitle(btcNamedXbt)).toBe("Bitcoin BTC");
    expect(fleetPositionTitle(nick)).toBe("Cold storage");
    expect(fleetPositionSnapshotSubtitle(nick)).toBe(
      "Cold storage · Bitcoin XBT",
    );
  });

  it("includes Price listing when it differs from the book symbol", () => {
    const row = sampleFleetRow({
      symbol: "E2E123",
      name: "E2E123",
      pricingTicker: "MSFT",
      sector: null,
    });
    expect(fleetPositionHeaderMeta(row)).toBe("MSFT · Broker");
  });
});

describe("applyHoldingNicknameToFleetRows", () => {
  it("updates every row with the same ticker", () => {
    const rows = [
      sampleFleetRow({ id: "1", symbol: "BKNG", name: "Legal" }),
      sampleFleetRow({ id: "2", symbol: "bkng", name: "Legal" }),
      sampleFleetRow({ id: "3", symbol: "AAPL", name: "Apple" }),
    ];
    const next = applyHoldingNicknameToFleetRows(rows, "BKNG", "Booking");
    expect(next.map((row) => row.name)).toEqual([
      "Booking",
      "Booking",
      "Apple",
    ]);
  });
});

describe("fleetInstrumentIdentifierLine", () => {
  it("joins labeled WKN and ISIN when both present", () => {
    expect(
      fleetInstrumentIdentifierLine({
        instrumentWkn: "a2qgr3",
        instrumentIsin: "ca89072t1021",
      }),
    ).toBe("WKN A2QGR3 · ISIN CA89072T1021");
  });

  it("returns single labeled identifier", () => {
    expect(
      fleetInstrumentIdentifierLine({
        instrumentWkn: "A2QGR3",
        instrumentIsin: null,
      }),
    ).toBe("WKN A2QGR3");
  });

  it("returns null when neither is set", () => {
    expect(
      fleetInstrumentIdentifierLine({
        instrumentWkn: "  ",
        instrumentIsin: null,
      }),
    ).toBeNull();
  });
});

describe("resolveFleetAvgCostDisplay", () => {
  it("returns native-only when currency matches base", () => {
    expect(
      resolveFleetAvgCostDisplay({
        avgCost: 100,
        currency: "EUR",
        baseCurrency: "EUR",
        costBasis: 10_000,
        quantity: 100,
      }),
    ).toEqual({
      primaryValue: 100,
      primaryCurrency: "EUR",
      secondaryBaseValue: null,
      secondaryBaseCurrency: null,
    });
  });

  it("adds base per-share when trade currency differs", () => {
    expect(
      resolveFleetAvgCostDisplay({
        avgCost: 113.3405,
        currency: "CAD",
        baseCurrency: "EUR",
        costBasis: 44_566.68,
        quantity: 600,
      }),
    ).toEqual({
      primaryValue: 113.3405,
      primaryCurrency: "CAD",
      secondaryBaseValue: 44_566.68 / 600,
      secondaryBaseCurrency: "EUR",
    });
  });

  it("returns null without avg cost", () => {
    expect(
      resolveFleetAvgCostDisplay({
        avgCost: null,
        currency: "CAD",
        baseCurrency: "EUR",
        costBasis: 100,
        quantity: 1,
      }),
    ).toBeNull();
  });
});

describe("fleetBitcoinQuantityCaption", () => {
  it("names each coin and does not add their quantities", () => {
    expect(
      fleetBitcoinQuantityCaption(
        [
          { symbol: "BTC", quantity: 1.5 },
          { symbol: "XBT", quantity: 0.5 },
          { symbol: "BTCB2", quantity: 2 },
          { symbol: "AAPL", quantity: 10 },
        ],
        (qty) => String(qty),
      ),
    ).toBe("2 Bitcoin BTC · 2 Bitcoin XBT");
    expect(
      fleetBitcoinQuantityCaption([{ symbol: "BTCB2", quantity: 3 }], String),
    ).toBe("3 Bitcoin XBT");
    expect(
      fleetBitcoinQuantityCaption([{ symbol: "BTC", quantity: 0 }], String),
    ).toBeUndefined();
  });
});

describe("parseFleetViewMode", () => {
  it("reads view from search params and falls back to highlight", () => {
    expect(parseFleetViewMode("view=cash")).toBe("cash");
    expect(parseFleetViewMode("view=btc")).toBe("btc");
    expect(parseFleetViewMode("view=xbt")).toBe("btc");
    expect(parseFleetViewMode("view=statement")).toBe("statement");
    expect(parseFleetViewMode("", "BTC")).toBe("btc");
    expect(parseFleetViewMode("", "XBT")).toBe("btc");
    expect(parseFleetViewMode("", "BTCB2")).toBe("btc");
    expect(parseFleetViewMode("", "BIP110")).toBe("btc");
    expect(parseFleetViewMode("", "EUR")).toBe("cash");
    expect(parseFleetViewMode("")).toBe("all");
  });
});

describe("resolveFleetSleeveTab", () => {
  const none = { equities: false, cash: false, btc: false, xbt: false };

  it("prefers an explicit sleeve that still has positions", () => {
    expect(
      resolveFleetSleeveTab("cash", {
        equities: true,
        cash: true,
        btc: false,
        xbt: false,
      }),
    ).toBe("cash");
    expect(
      resolveFleetSleeveTab("btc", {
        equities: true,
        cash: true,
        btc: true,
        xbt: true,
      }),
    ).toBe("btc");
    expect(
      resolveFleetSleeveTab("xbt", {
        equities: true,
        cash: true,
        btc: false,
        xbt: true,
      }),
    ).toBe("btc");
  });

  it("lands All on equities, then cash, then Bitcoin", () => {
    expect(
      resolveFleetSleeveTab("all", {
        equities: true,
        cash: true,
        btc: true,
        xbt: true,
      }),
    ).toBe("equities");
    expect(
      resolveFleetSleeveTab("all", {
        equities: false,
        cash: true,
        btc: true,
        xbt: true,
      }),
    ).toBe("cash");
    expect(
      resolveFleetSleeveTab("all", {
        equities: false,
        cash: false,
        btc: true,
        xbt: true,
      }),
    ).toBe("btc");
    expect(
      resolveFleetSleeveTab("all", {
        equities: false,
        cash: false,
        btc: false,
        xbt: true,
      }),
    ).toBe("btc");
  });

  it("falls through when the requested sleeve is empty", () => {
    expect(
      resolveFleetSleeveTab("cash", {
        equities: true,
        cash: false,
        btc: false,
        xbt: false,
      }),
    ).toBe("equities");
    expect(resolveFleetSleeveTab("all", none)).toBe("equities");
    expect(resolveFleetSleeveTab("btc", none)).toBe("btc");
    expect(resolveFleetSleeveTab("xbt", none)).toBe("btc");
    expect(resolveFleetSleeveTab("all", { statement: true })).toBe("statement");
  });
});

describe("parseFleetPreciousMetalFromParams", () => {
  it("accepts 1/true/yes", () => {
    expect(parseFleetPreciousMetalFromParams("metal=1")).toBe(true);
    expect(parseFleetPreciousMetalFromParams("metal=true")).toBe(true);
    expect(parseFleetPreciousMetalFromParams({ metal: "yes" })).toBe(true);
    expect(parseFleetPreciousMetalFromParams("metal=0")).toBe(false);
    expect(parseFleetPreciousMetalFromParams("")).toBe(false);
  });
});

describe("parseFleetNeedsFeedFromParams", () => {
  it("accepts 1/true/yes", () => {
    expect(parseFleetNeedsFeedFromParams("needsFeed=1")).toBe(true);
    expect(parseFleetNeedsFeedFromParams("needsFeed=true")).toBe(true);
    expect(parseFleetNeedsFeedFromParams({ needsFeed: "yes" })).toBe(true);
    expect(parseFleetNeedsFeedFromParams("needsFeed=0")).toBe(false);
    expect(parseFleetNeedsFeedFromParams("")).toBe(false);
  });
});

describe("partitionFleetRows", () => {
  it("splits cash, BTC, and equities without overlap", () => {
    const rows = [
      sampleFleetRow({
        id: "cash-1",
        symbol: "EUR",
        assetClass: "cash",
        marketValue: 5000,
      }),
      sampleFleetRow({
        id: "btc-1",
        symbol: "BTC",
        assetClass: "bitcoin",
        marketValue: 30000,
      }),
      sampleFleetRow({
        id: "eq-1",
        symbol: "AAPL",
        assetClass: "us_equity",
        marketValue: 15000,
      }),
    ];

    const parts = partitionFleetRows(rows);
    expect(parts.cash).toHaveLength(1);
    expect(parts.btc).toHaveLength(1);
    expect(parts.equities).toHaveLength(1);
    expect(parts.xbt).toHaveLength(0);
    expect(sumFleetMarketValue(rows)).toBe(
      sumFleetMarketValue([
        ...parts.cash,
        ...parts.btc,
        ...parts.xbt,
        ...parts.equities,
      ]),
    );
  });

  it("sums quantities across rows", () => {
    const rows = [
      sampleFleetRow({ id: "btc-1", symbol: "BTC", quantity: 0.25 }),
      sampleFleetRow({ id: "btc-2", symbol: "BTC", quantity: 0.5 }),
    ];
    expect(sumFleetQuantity(rows)).toBeCloseTo(0.75);
    expect(sumFleetQuantity([])).toBe(0);
  });

  it("keeps the XBT ticker on Bitcoin and books BTCB2 as XBT", () => {
    const parts = partitionFleetRows([
      sampleFleetRow({
        id: "xbt-ticker",
        symbol: "XBT",
        assetClass: "bitcoin",
        marketValue: 100,
      }),
      sampleFleetRow({
        id: "fork",
        symbol: "BTCB2",
        assetClass: "bitcoin",
        marketValue: 40,
      }),
      sampleFleetRow({
        id: "alias",
        symbol: "BIP110",
        assetClass: "bitcoin",
        marketValue: 10,
      }),
    ]);
    expect(parts.btc.map((row) => row.symbol)).toEqual(["XBT"]);
    expect(parts.xbt.map((row) => row.symbol)).toEqual(["BTCB2", "BIP110"]);
    expect(parts.equities).toHaveLength(0);
  });

  it("routes eToro Bitcoin CFD lots into the BTC view", () => {
    const parts = partitionFleetRows([
      sampleFleetRow({
        id: "btc-cfd-1",
        symbol: "BTC.CFD",
        assetClass: "bitcoin",
        marketValue: 4000,
      }),
    ]);
    expect(parts.btc).toHaveLength(1);
    expect(parts.btc[0]?.symbol).toBe("BTC.CFD");
    expect(parts.equities).toHaveLength(0);
  });

  it("routes ETF holdings into equities, not BTC", () => {
    const parts = partitionFleetRows([
      sampleFleetRow({
        id: "ibit-1",
        symbol: "IBIT",
        name: "iShares Bitcoin Trust",
        assetClass: "etf",
        marketValue: 3000,
      }),
      sampleFleetRow({
        id: "vwce-1",
        symbol: "VWCE",
        name: "Vanguard FTSE All-World UCITS ETF",
        assetClass: "etf",
        marketValue: 5000,
      }),
    ]);
    expect(parts.equities.map((row) => row.symbol)).toEqual(["IBIT", "VWCE"]);
    expect(parts.btc).toHaveLength(0);
  });

  it("routes eToro non-BTC CFD lots into equities", () => {
    const parts = partitionFleetRows([
      sampleFleetRow({
        id: "eth-cfd-1",
        symbol: "ETH.CFD",
        assetClass: "us_equity",
        marketValue: 2500,
      }),
    ]);
    expect(parts.equities).toHaveLength(1);
    expect(parts.equities[0]?.symbol).toBe("ETH.CFD");
    expect(parts.btc).toHaveLength(0);
  });

  it("routes non-BTC crypto into equities", () => {
    const rows = [
      sampleFleetRow({
        id: "eth-1",
        symbol: "ETH",
        assetClass: "bitcoin",
        marketValue: 8000,
      }),
    ];

    const parts = partitionFleetRows(rows);
    expect(parts.equities).toHaveLength(1);
    expect(parts.equities[0]?.symbol).toBe("ETH");
    expect(parts.cash).toHaveLength(0);
    expect(parts.btc).toHaveLength(0);
  });
});

describe("filterFleetRows", () => {
  it("filters by account and search query", () => {
    const rows = [
      sampleFleetRow({ id: "1", accountId: "a1", accountName: "Broker" }),
      sampleFleetRow({
        id: "2",
        accountId: "a2",
        accountName: "Cash",
        symbol: "EUR",
        assetClass: "cash",
      }),
    ];

    expect(filterFleetRows(rows, { accountId: "a2" })).toHaveLength(1);
    expect(filterFleetRows(rows, { accountIds: ["a1", "a2"] })).toHaveLength(2);
    expect(filterFleetRows(rows, { search: "eur" })).toHaveLength(1);
    const coins = [
      sampleFleetRow({
        id: "btc",
        symbol: "BTC",
        name: "BTC",
        assetClass: "bitcoin",
      }),
      sampleFleetRow({
        id: "fork",
        symbol: "BTCB2",
        name: "XBT*",
        assetClass: "bitcoin",
      }),
    ];
    expect(
      filterFleetRows(coins, { search: "Bitcoin BTC" }).map(
        (row) => row.symbol,
      ),
    ).toEqual(["BTC"]);
    expect(
      filterFleetRows(coins, { search: "Bitcoin XBT" }).map(
        (row) => row.symbol,
      ),
    ).toEqual(["BTCB2"]);
    expect(
      filterFleetRows([sampleFleetRow({ name: "Café Łódź", symbol: "CAFE" })], {
        search: "lodz",
      }),
    ).toHaveLength(1);
  });

  it("searches position notes but not consolidation markers", () => {
    const rows = [
      sampleFleetRow({
        notes: mergeConsolidationMarker("dividend play", ["depot-b"]),
      }),
      sampleFleetRow({
        id: "holding-2",
        notes: "<!--captain:consolidated:depot-b-->",
      }),
    ];

    expect(filterFleetRows(rows, { search: "dividend" })).toHaveLength(1);
    expect(filterFleetRows(rows, { search: "consolidated" })).toHaveLength(0);
    expect(filterFleetRows(rows, { search: "captain" })).toHaveLength(0);
  });

  it("filters by asset class and needs-feed status", () => {
    const rows = [
      sampleFleetRow({
        id: "1",
        assetClass: "us_equity",
        priceFeedStatus: "live",
      }),
      sampleFleetRow({
        id: "2",
        assetClass: "etf",
        priceFeedStatus: "stale",
      }),
      sampleFleetRow({
        id: "3",
        assetClass: "etf",
        priceFeedStatus: "unresolved",
      }),
    ];

    expect(filterFleetRows(rows, { assetClass: "etf" })).toHaveLength(2);
    expect(filterFleetRows(rows, { needsFeedOnly: true })).toHaveLength(2);
    expect(
      filterFleetRows(
        [
          sampleFleetRow({
            id: "gold",
            assetClass: "eu_equity",
            symbol: "4GLD",
            name: "Xetra-Gold",
            instrumentIsin: "DE000A0S9GB0",
          }),
          sampleFleetRow({
            id: "miner",
            assetClass: "etf",
            symbol: "GDX",
            name: "VanEck Gold Miners UCITS ETF",
          }),
        ],
        { preciousMetalOnly: true },
      ).map((row) => row.id),
    ).toEqual(["gold"]);
    expect(
      filterFleetRows(rows, { assetClass: "etf", needsFeedOnly: true }),
    ).toHaveLength(2);
  });
});

describe("fleetQuoteAttention", () => {
  it("names a missing quote separately from a stale price", () => {
    expect(fleetQuoteAttention("unresolved")).toBe("missing");
    expect(fleetQuoteAttention("live", true)).toBe("missing");
    expect(fleetQuoteAttention("stale")).toBe("stale");
    expect(fleetQuoteAttention("live")).toBeNull();
    expect(fleetQuoteAttention("delayed")).toBeNull();
    expect(fleetQuoteAttention("na")).toBeNull();
  });
});

describe("mergeFleetRowsById", () => {
  it("keeps optimistic metadata when server refresh is stale", () => {
    const server = [
      sampleFleetRow({
        name: "Old name",
        priceFeedStatus: "stale",
        priceUpdatedAt: "2026-06-30T10:00:00.000Z",
      }),
    ];
    const local = [
      sampleFleetRow({
        name: "Renamed in sheet",
        priceFeedStatus: "live",
        priceUpdatedAt: "2026-06-30T12:00:00.000Z",
      }),
    ];

    expect(mergeFleetRowsById(server, local)).toEqual(local);
  });

  it("drops local-only rows so full sells leave the fleet", () => {
    const local = [sampleFleetRow({ id: "holding-sold", symbol: "SOLD" })];
    // Authoritative holdings list no longer includes the closed position.
    expect(mergeFleetRowsById([], local)).toEqual([]);
  });

  it("prefers newer server prices when local row is older", () => {
    const server = [
      sampleFleetRow({
        lastPrice: 120,
        marketValue: 1200,
        priceFeedStatus: "live",
        priceUpdatedAt: "2026-06-30T13:00:00.000Z",
      }),
    ];
    const local = [
      sampleFleetRow({
        lastPrice: 110,
        marketValue: 1100,
        priceFeedStatus: "live",
        priceUpdatedAt: "2026-06-30T12:00:00.000Z",
      }),
    ];

    expect(mergeFleetRowsById(server, local)).toEqual(server);
  });

  it("keeps a just-saved connected listing over a stale unresolved refresh", () => {
    const server = [
      sampleFleetRow({
        symbol: "A2QL4H",
        pricingTicker: null,
        priceFeedStatus: "unresolved",
        priceUpdatedAt: "2026-08-17T15:00:00.000Z",
      }),
    ];
    const local = [
      sampleFleetRow({
        symbol: "A2QL4H",
        pricingTicker: "XFRA:9WY",
        priceFeedStatus: "delayed",
        priceUpdatedAt: "2026-08-17T15:00:00.000Z",
      }),
    ];
    expect(mergeFleetRowsById(server, local)[0]).toMatchObject({
      pricingTicker: "XFRA:9WY",
      priceFeedStatus: "delayed",
    });
  });

  it("prefers server after live-feed ticker save (same freshness, new ticker)", () => {
    const server = [
      sampleFleetRow({
        pricingTicker: "XFRA:DN3",
        lastPrice: 1.16,
        marketValue: 23200,
        priceFeedStatus: "live",
        priceUpdatedAt: "2026-07-29T19:00:00.000Z",
      }),
    ];
    const local = [
      sampleFleetRow({
        pricingTicker: null,
        lastPrice: 0,
        marketValue: 0,
        priceFeedStatus: "unresolved",
        priceUpdatedAt: "2026-07-29T18:00:00.000Z",
      }),
    ];

    expect(mergeFleetRowsById(server, local)).toEqual(server);
  });

  it("keeps optimistic listing ticker when server refresh is equal freshness", () => {
    // Mirrors fleet handleFeedSaved: local row already shows 60D.F; server
    // catch-up must not regress to the old XETR feed when timestamps match.
    const server = [
      sampleFleetRow({
        pricingTicker: "XETR:60D",
        priceFeedStatus: "live",
        priceUpdatedAt: "2026-07-29T19:00:00.000Z",
      }),
    ];
    const local = [
      sampleFleetRow({
        pricingTicker: "60D.F",
        priceFeedStatus: "live",
        priceUpdatedAt: "2026-07-29T19:00:00.000Z",
      }),
    ];
    expect(mergeFleetRowsById(server, local)[0]?.pricingTicker).toBe("60D.F");
  });
});

describe("applySavedInstrumentToFleetRows", () => {
  it("stamps the listing and a connected feed after a verified save", () => {
    const rows = [
      sampleFleetRow({
        symbol: "A2QL4H",
        assetClass: "us_equity",
        pricingTicker: null,
        priceFeedStatus: "unresolved",
        instrumentWkn: "A2QL4H",
        instrumentIsin: null,
      }),
      sampleFleetRow({ id: "other", symbol: "SAP" }),
    ];

    const next = applySavedInstrumentToFleetRows(rows, {
      symbol: "A2QL4H",
      assetClass: "eu_equity",
      pricingTicker: "XFRA:9WY",
      isin: "US88262P1021",
      wkn: "A2QL4H",
      priceFeedStatus: "unresolved",
      quoteVerifiedAt: "2026-08-17T16:00:00.000Z",
    });

    expect(next[0]).toMatchObject({
      symbol: "A2QL4H",
      assetClass: "eu_equity",
      pricingTicker: "XFRA:9WY",
      instrumentIsin: "US88262P1021",
      instrumentWkn: "A2QL4H",
      priceFeedStatus: "delayed",
    });
    expect(next[1]?.symbol).toBe("SAP");
  });

  it("keeps a live status from the save response", () => {
    const rows = [
      sampleFleetRow({ symbol: "A2QL4H", priceFeedStatus: "unresolved" }),
    ];
    const next = applySavedInstrumentToFleetRows(rows, {
      symbol: "A2QL4H",
      assetClass: "eu_equity",
      pricingTicker: "9WY.F",
      isin: null,
      wkn: "A2QL4H",
      priceFeedStatus: "live",
      quoteVerifiedAt: "2026-08-17T16:00:00.000Z",
    });
    expect(next[0]?.priceFeedStatus).toBe("live");
  });

  it("stamps last price from the verified quote so the table does not stay empty", () => {
    const rows = [
      sampleFleetRow({
        symbol: "A2QL4H",
        lastPrice: null,
        lastPriceNative: null,
        marketValue: 0,
        priceFeedStatus: "unresolved",
        pricingTicker: null,
        quantity: 20,
      }),
    ];
    const next = applySavedInstrumentToFleetRows(
      rows,
      {
        symbol: "A2QL4H",
        assetClass: "eu_equity",
        pricingTicker: "9WY.F",
        isin: null,
        wkn: "A2QL4H",
        priceFeedStatus: "unresolved",
        quoteVerifiedAt: "2026-08-18T10:00:00.000Z",
      },
      {
        lastPrice: 41.2,
        lastPriceNative: 41.2,
        priceUpdatedAt: "2026-08-18T10:00:00.000Z",
      },
    );
    expect(next[0]).toMatchObject({
      pricingTicker: "9WY.F",
      lastPrice: 41.2,
      lastPriceNative: 41.2,
      marketValue: 824,
      priceFeedStatus: "delayed",
      priceUpdatedAt: "2026-08-18T10:00:00.000Z",
    });
  });

  it("does not keep the previous listing native on a EUR overlay", () => {
    const rows = [
      sampleFleetRow({
        symbol: "A2QL4H",
        currency: "EUR",
        lastPrice: 110,
        lastPriceNative: 120,
        priceFeedStatus: "unresolved",
      }),
    ];
    const next = applySavedInstrumentToFleetRows(
      rows,
      {
        symbol: "A2QL4H",
        assetClass: "eu_equity",
        pricingTicker: "9WY.F",
        isin: null,
        wkn: "A2QL4H",
        priceFeedStatus: "delayed",
        quoteVerifiedAt: "2026-08-18T10:00:00.000Z",
      },
      {
        lastPrice: 41.2,
        lastPriceNative: 45,
        nativeCurrency: "USD",
        priceUpdatedAt: "2026-08-18T10:00:00.000Z",
      },
    );
    expect(next[0]?.lastPrice).toBe(41.2);
    expect(next[0]?.lastPriceNative).toBe(41.2);
  });

  it("does not hide the last equity after a working feed is saved under needsFeed", () => {
    const rows = [
      sampleFleetRow({
        symbol: "A2QL4H",
        assetClass: "eu_equity",
        priceFeedStatus: "unresolved",
        pricingTicker: null,
      }),
      sampleFleetRow({
        id: "cash-1",
        symbol: "EUR",
        assetClass: "cash",
        priceFeedStatus: "na",
      }),
    ];

    const afterSave = applySavedInstrumentToFleetRows(rows, {
      symbol: "A2QL4H",
      assetClass: "eu_equity",
      pricingTicker: "9WY.F",
      isin: null,
      wkn: "A2QL4H",
      priceFeedStatus: "live",
      quoteVerifiedAt: "2026-08-18T10:00:00.000Z",
    });

    const equities = partitionFleetRows(afterSave).equities;
    const needsFeedCount = countFleetRowsNeedingFeed(equities);
    const retain = shouldRetainNeedsFeedFilter(true, needsFeedCount);

    expect(needsFeedCount).toBe(0);
    expect(retain).toBe(false);
    expect(filterFleetRows(equities, { needsFeedOnly: retain })).toHaveLength(
      1,
    );
    // Lingering `?needsFeed=1` is the bug: stocks vanish, Alle shows cash only.
    expect(filterFleetRows(equities, { needsFeedOnly: true })).toHaveLength(0);
  });
});

describe("fleetRowsMembershipKey", () => {
  const row = (id: string, quantity: number, symbol: string) => ({
    id,
    quantity,
    symbol,
  });

  it("is equal for the same positions, whatever the prices", () => {
    const server = [row("a", 10, "AMZN"), row("b", 2.5, "NVDA")];
    const live = [
      { ...row("a", 10, "AMZN"), lastPrice: 201.3 },
      { ...row("b", 2.5, "NVDA"), lastPrice: 140.1 },
    ];
    expect(fleetRowsMembershipKey(live)).toBe(fleetRowsMembershipKey(server));
  });

  it("moves on a sell, a closed position, a new position or a rename", () => {
    const base = fleetRowsMembershipKey([
      row("a", 10, "AMZN"),
      row("b", 2, "NVDA"),
    ]);
    for (const rows of [
      [row("a", 7, "AMZN"), row("b", 2, "NVDA")],
      [row("a", 10, "AMZN")],
      [row("a", 10, "AMZN"), row("b", 2, "NVDA"), row("c", 1, "SAP")],
      [row("a", 10, "AMZN.DE"), row("b", 2, "NVDA")],
    ]) {
      expect(fleetRowsMembershipKey(rows)).not.toBe(base);
    }
  });

  it("is empty for no positions", () => {
    expect(fleetRowsMembershipKey([])).toBe("");
  });
});

describe("mergeFleetRowsById (statement funds)", () => {
  it("accepts a backdated statementAsOf from server instead of keeping stale local row", () => {
    const local = sampleFleetRow({
      id: "fund-1",
      symbol: "849105",
      quoteMode: "statement",
      priceFeedStatus: "na",
      statementAsOf: "2026-09-30",
      priceUpdatedAt: "2026-09-30T12:00:00.000Z",
      lastPriceNative: 55,
      marketValue: 550,
    });
    const server = sampleFleetRow({
      id: "fund-1",
      symbol: "849105",
      quoteMode: "statement",
      priceFeedStatus: "na",
      statementAsOf: "2026-08-31",
      priceUpdatedAt: "2026-08-31T12:00:00.000Z",
      lastPriceNative: 52,
      marketValue: 520,
    });
    const merged = mergeFleetRowsById([server], [local]);
    expect(merged[0]?.statementAsOf).toBe("2026-08-31");
    expect(merged[0]?.marketValue).toBe(520);
  });
});
