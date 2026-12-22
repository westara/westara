import { describe, expect, it } from "vitest";
import {
  classifyEtoroCashKind,
  collectEtoroHistoryWindows,
  emptyEtoroSkipCounts,
  etoroHistoryCursorAfterFetch,
  etoroHistoryWindowsToFetch,
  etoroNextHistoryMinDate,
  etoroOrderBookingsFromCloses,
  ingestibleOpenQty,
  mapEtoroApiCashMove,
  mapEtoroApiClosedTrade,
  mapEtoroApiOpenPosition,
} from "@/lib/captain/etoro-connect/etoro-connect-ingest-shared";
import {
  compactLiveBookChipLabel,
  depotHolenSourceLabels,
  etoroConnectPaceMsFromEnv,
  joinDepotHolenSources,
  joinLiveBookHolenLabels,
  liveBookHolenLabels,
} from "@/lib/captain/etoro-connect/etoro-connect-shared";
import {
  etoroIsoDateOnly,
  parseEtoroInstrumentDisplay,
  parseEtoroInstrumentTypes,
} from "@/lib/captain/etoro-connect/etoro-connect-vendor-shared";

describe("mapEtoroApiClosedTrade", () => {
  it("emits buy+sell with CSV identity", () => {
    const skipped = emptyEtoroSkipCounts();
    const rows = mapEtoroApiClosedTrade(
      {
        positionId: 1001,
        leverage: 1,
        openRate: 150,
        closeRate: 162,
        openTimestamp: "2026-01-15T10:00:00Z",
        closeTimestamp: "2026-02-20T16:00:00Z",
        units: 10,
        symbol: "AAPL",
        isin: "US0378331005",
        assetType: "Stocks",
        currency: "USD",
      },
      "eToro",
      skipped,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]["External Ref"]).toBe("etoro:pos:1001:open");
    expect(rows[1]["External Ref"]).toBe("etoro:pos:1001:close");
    expect(rows[0].Type).toBe("Buy");
    expect(rows[1].Type).toBe("Sell");
    expect(emptyEtoroSkipCounts()).toEqual({
      cfd: 0,
      leverage: 0,
      copy: 0,
      unmapped: 0,
    });
    expect(skipped.cfd + skipped.leverage + skipped.copy).toBe(0);
  });

  it("skips leverage, copy, and shorts", () => {
    const skipped = emptyEtoroSkipCounts();
    expect(
      mapEtoroApiClosedTrade(
        {
          positionId: 2,
          leverage: 5,
          units: 1,
          openTimestamp: "2026-01-01",
          closeTimestamp: "2026-01-02",
          symbol: "AAPL",
          assetType: "Stocks",
        },
        "eToro",
        skipped,
      ),
    ).toEqual([]);
    expect(skipped.leverage).toBe(1);
    mapEtoroApiClosedTrade(
      {
        positionId: 3,
        leverage: 1,
        units: 1,
        socialTradeId: 99,
        openTimestamp: "2026-01-01",
        closeTimestamp: "2026-01-02",
        symbol: "AAPL",
        assetType: "Stocks",
      },
      "eToro",
      skipped,
    );
    expect(skipped.copy).toBe(1);
    const copyBook = emptyEtoroSkipCounts();
    const copyRows = mapEtoroApiClosedTrade(
      {
        positionId: 31,
        leverage: 5,
        units: 2,
        socialTradeId: 99,
        openTimestamp: "2026-01-01",
        closeTimestamp: "2026-01-02",
        openRate: 10,
        closeRate: 12,
        symbol: "AAPL",
        assetType: "Stocks",
      },
      "eToro",
      copyBook,
      undefined,
      undefined,
      { copyAccountName: "eToro · CopyTrader" },
    );
    expect(copyRows).toHaveLength(2);
    expect(copyRows.every((row) => row.Account === "eToro · CopyTrader")).toBe(
      true,
    );
    expect(copyBook.copy).toBe(0);
    mapEtoroApiClosedTrade(
      {
        positionId: 4,
        leverage: 1,
        units: 1,
        direction: "short",
        openTimestamp: "2026-01-01",
        closeTimestamp: "2026-01-02",
        symbol: "GOLD",
        assetType: "CFD",
      },
      "eToro",
      skipped,
    );
    expect(skipped.cfd).toBe(1);
  });
});

describe("mapEtoroApiCashMove", () => {
  it("uses cash identity", () => {
    const row = mapEtoroApiCashMove(
      {
        bookedOn: "2026-01-02",
        amount: 2000,
        kind: "deposit",
      },
      "eToro",
    );
    expect(row?.Type).toBe("Transfer In");
    expect(row?.Symbol).toBe("CASH");
    expect(row?.["External Ref"]).toBe("etoro:cash:deposit:2026-01-02:200000");
  });
});

describe("classifyEtoroCashKind", () => {
  it("maps dividend, deposit, and withdrawal", () => {
    expect(classifyEtoroCashKind("Dividend")).toBe("dividend");
    expect(classifyEtoroCashKind("Deposit")).toBe("deposit");
    expect(classifyEtoroCashKind("Withdrawal")).toBe("withdrawal");
    expect(classifyEtoroCashKind("Fee")).toBeNull();
  });
});

describe("etoroConnectPaceMsFromEnv", () => {
  it("clamps to the vendor 60 GET/min floor", () => {
    expect(etoroConnectPaceMsFromEnv(undefined)).toBe(1100);
    expect(etoroConnectPaceMsFromEnv("50")).toBe(500);
    expect(etoroConnectPaceMsFromEnv("20000")).toBe(10_000);
  });
});

describe("depotHolenSourceLabels", () => {
  it("joins eToro and bank without a second control", () => {
    expect(
      joinDepotHolenSources(
        depotHolenSourceLabels({ etoro: true, bankLabel: "Commerzbank" }),
      ),
    ).toBe("eToro · Commerzbank");
    expect(depotHolenSourceLabels({ etoro: true, bankLabel: null })).toEqual([
      "eToro",
    ]);
    expect(depotHolenSourceLabels({ etoro: false, bankLabel: "  " })).toEqual(
      [],
    );
  });
});

describe("liveBookHolenLabels", () => {
  it("uses the many-banks caption instead of a single name", () => {
    expect(
      joinLiveBookHolenLabels(
        liveBookHolenLabels({
          etoro: true,
          bankLabel: "Commerzbank",
          bankCount: 2,
          banksManyLabel: "2 banks",
        }),
      ),
    ).toBe("eToro · 2 banks");
  });

  it("joins eToro with a live VR Bank login", () => {
    expect(
      joinLiveBookHolenLabels(
        liveBookHolenLabels({
          etoro: true,
          bankLabel: "VR Bank",
          bankCount: 1,
        }),
      ),
    ).toBe("eToro · VR Bank");
  });
});

describe("compactLiveBookChipLabel", () => {
  it("keeps brokers and collapses several banks to the count", () => {
    expect(
      compactLiveBookChipLabel({
        brokerLabels: ["eToro"],
        bankLabel: null,
        bankCount: 3,
        banksManyLabel: "3 Banken",
      }),
    ).toBe("eToro · 3 Banken");
  });

  it("drops holder names from a single bank", () => {
    expect(
      compactLiveBookChipLabel({
        brokerLabels: ["eToro"],
        bankLabel: "VR RegionalBank eG · Holder One · Holder Two",
        bankCount: 1,
      }),
    ).toBe("eToro · VR RegionalBank eG");
  });
});

describe("mapEtoroApiOpenPosition", () => {
  it("keeps real Bitcoin opens and books lev-1 Bitcoin CFDs as BTC.CFD", () => {
    const skipped = emptyEtoroSkipCounts();
    const realBtc = mapEtoroApiOpenPosition(
      {
        positionId: 1,
        symbol: "BTC",
        name: "Bitcoin",
        units: 0.15,
        openRate: 100000.5,
        openTimestamp: "2025-08-14T22:02:00Z",
        leverage: 1,
        settlementType: "real",
        direction: "long",
        assetType: "Crypto",
        currency: "USD",
      },
      "eToro",
      skipped,
    );
    expect(realBtc?.Type).toBe("Buy");
    expect(realBtc?.Symbol).toBe("BTC");
    expect(realBtc?.["External Ref"]).toBe("etoro:pos:1:open");
    const cfdBtc = mapEtoroApiOpenPosition(
      {
        positionId: 2,
        symbol: "BTC",
        name: "Bitcoin",
        units: 0.75,
        openRate: 40000.5,
        openTimestamp: "2025-01-11T00:10:00Z",
        leverage: 1,
        settlementType: "cfd",
        direction: "long",
        assetType: "Crypto",
      },
      "eToro",
      skipped,
    );
    expect(cfdBtc?.Symbol).toBe("BTC.CFD");
    expect(cfdBtc?.Name).toBe("Bitcoin CFD");
    expect(cfdBtc?.["External Ref"]).toBe("etoro:pos:2:open");
    expect(skipped.cfd).toBe(0);
  });

  it("books lev-1 ETH CFDs as ETH.CFD and still skips leveraged Bitcoin CFD", () => {
    const skipped = emptyEtoroSkipCounts();
    const ethCfd = mapEtoroApiOpenPosition(
      {
        positionId: 3,
        symbol: "ETH",
        name: "Ethereum",
        units: 1,
        openRate: 2000,
        openTimestamp: "2025-01-11T00:10:00Z",
        leverage: 1,
        settlementType: "cfd",
        direction: "long",
        assetType: "Crypto",
      },
      "eToro",
      skipped,
    );
    expect(ethCfd?.Symbol).toBe("ETH.CFD");
    expect(ethCfd?.Name).toBe("Ethereum CFD");
    expect(skipped.cfd).toBe(0);
    expect(
      mapEtoroApiOpenPosition(
        {
          positionId: 4,
          symbol: "BTC",
          name: "Bitcoin",
          units: 0.1,
          openRate: 50000,
          openTimestamp: "2025-01-11T00:10:00Z",
          leverage: 2,
          settlementType: "cfd",
          direction: "long",
          assetType: "Crypto",
        },
        "eToro",
        skipped,
      ),
    ).toBeNull();
    expect(skipped.leverage).toBe(1);
  });

  it("books a partial-close slice on the booked ticker without a second open", () => {
    const skipped = emptyEtoroSkipCounts();
    const parentId = "1000000101";
    const sliceId = "1000000102";
    const orderId = 1000000103;
    const bookings = etoroOrderBookingsFromCloses(
      [
        { positionId: parentId, orderId, units: 0.5 },
        { positionId: sliceId, orderId, units: 0.25 },
      ],
      new Map([
        [parentId, { symbol: "BTC.CFD", account: "eToro", units: 0.75 }],
      ]),
    );
    const rows = mapEtoroApiClosedTrade(
      {
        positionId: sliceId,
        orderId,
        leverage: 1,
        direction: "long",
        openRate: 40000.5,
        closeRate: 80000.5,
        openTimestamp: "2024-02-05T10:00:00.000Z",
        closeTimestamp: "2026-09-23T07:00:00.000Z",
        units: 0.25,
        symbol: "BTC",
        name: "Bitcoin",
        assetType: "Crypto",
      },
      "eToro",
      skipped,
      new Set([parentId]),
      new Map([[parentId, "BTC.CFD"]]),
      undefined,
      bookings,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.Type).toBe("Sell");
    expect(rows[0]?.Symbol).toBe("BTC.CFD");
    expect(rows[0]?.Qty).toBeCloseTo(0.25);
    expect(rows[0]?.Price).toBeCloseTo(80000.5);
    expect(rows[0]?.Date).toBe("2026-09-23");
    expect(rows[0]?.["External Ref"]).toBe(`etoro:pos:${sliceId}:close`);
    expect(skipped.cfd).toBe(0);
  });

  it("does not link a partial close when orderId is empty", () => {
    const skipped = emptyEtoroSkipCounts();
    const bookings = etoroOrderBookingsFromCloses(
      [{ positionId: "1000000101", orderId: 0, units: 0.5 }],
      new Map([
        ["1000000101", { symbol: "BTC.CFD", account: "eToro", units: 0.75 }],
      ]),
    );
    expect(bookings.size).toBe(0);
    const rows = mapEtoroApiClosedTrade(
      {
        positionId: "1000000102",
        orderId: 0,
        leverage: 1,
        openRate: 40000.5,
        closeRate: 80000.5,
        openTimestamp: "2024-02-05T10:00:00.000Z",
        closeTimestamp: "2026-09-23T07:00:00.000Z",
        units: 0.25,
        symbol: "BTC",
        assetType: "Crypto",
      },
      "eToro",
      skipped,
      new Set(["1000000101"]),
      new Map([["1000000101", "BTC.CFD"]]),
      undefined,
      bookings,
    );
    expect(rows).toHaveLength(0);
    expect(skipped.cfd).toBe(1);
  });

  it("does not book a slice when the open is only the remainder", () => {
    const skipped = emptyEtoroSkipCounts();
    const bookings = etoroOrderBookingsFromCloses(
      [
        { positionId: "1000000101", orderId: 1000000103, units: 0.5 },
        { positionId: "1000000102", orderId: 1000000103, units: 0.25 },
      ],
      new Map([
        ["1000000101", { symbol: "BTC.CFD", account: "eToro", units: 0.5 }],
      ]),
    );
    expect(bookings.size).toBe(0);
    const rows = mapEtoroApiClosedTrade(
      {
        positionId: "1000000102",
        orderId: 1000000103,
        leverage: 1,
        openRate: 40000.5,
        closeRate: 80000.5,
        openTimestamp: "2024-02-05T10:00:00.000Z",
        closeTimestamp: "2026-09-23T07:00:00.000Z",
        units: 0.25,
        symbol: "BTC",
        assetType: "Crypto",
      },
      "eToro",
      skipped,
      new Set(["1000000101"]),
      new Map([["1000000101", "BTC.CFD"]]),
      undefined,
      bookings,
    );
    expect(rows).toHaveLength(0);
    expect(skipped.cfd).toBe(1);
  });

  it("still skips a leveraged sibling that shares an order id", () => {
    const skipped = emptyEtoroSkipCounts();
    const bookings = etoroOrderBookingsFromCloses(
      [
        { positionId: "1", orderId: 99, units: 1 },
        { positionId: "2", orderId: 99, units: 1 },
      ],
      new Map([["1", { symbol: "BTC.CFD", account: "eToro", units: 2 }]]),
    );
    const rows = mapEtoroApiClosedTrade(
      {
        positionId: "2",
        orderId: 99,
        leverage: 2,
        openRate: 100,
        closeRate: 110,
        openTimestamp: "2024-01-10T00:00:00Z",
        closeTimestamp: "2026-09-23T00:00:00Z",
        units: 1,
        symbol: "BTC",
        assetType: "Crypto",
        settlementType: "cfd",
      },
      "eToro",
      skipped,
      new Set(["1"]),
      new Map([["1", "BTC.CFD"]]),
      undefined,
      bookings,
    );
    expect(rows).toHaveLength(0);
    expect(skipped.leverage).toBe(1);
  });

  it("closes a Bitcoin CFD on the booked BTC.CFD ticker", () => {
    const skipped = emptyEtoroSkipCounts();
    const rows = mapEtoroApiClosedTrade(
      {
        positionId: 2,
        leverage: 1,
        openRate: 40000.5,
        closeRate: 50000,
        openTimestamp: "2025-01-11T00:10:00Z",
        closeTimestamp: "2026-01-01T00:00:00Z",
        units: 0.2,
        symbol: "BTC",
        assetType: "Crypto",
      },
      "eToro",
      skipped,
      new Set(["2"]),
      new Map([["2", "BTC.CFD"]]),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.Type).toBe("Sell");
    expect(rows[0]?.Symbol).toBe("BTC.CFD");
    expect(rows[0]?.["External Ref"]).toBe("etoro:pos:2:close");
    expect(skipped.cfd).toBe(0);
  });

  it("emits only the close when crypto history follows a booked real open", () => {
    const skipped = emptyEtoroSkipCounts();
    const rows = mapEtoroApiClosedTrade(
      {
        positionId: 1,
        leverage: 1,
        openRate: 100,
        closeRate: 110,
        openTimestamp: "2025-08-14T22:02:00Z",
        closeTimestamp: "2026-01-01T00:00:00Z",
        units: 0.14,
        symbol: "BTC",
        assetType: "Crypto",
      },
      "eToro",
      skipped,
      new Set(["1"]),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.Type).toBe("Sell");
    expect(rows[0]?.["External Ref"]).toBe("etoro:pos:1:close");
    expect(skipped.cfd).toBe(0);
  });

  it("keeps lev-1 IBIT stock CFDs as IBIT, not BTC.CFD", () => {
    const skipped = emptyEtoroSkipCounts();
    const row = mapEtoroApiOpenPosition(
      {
        positionId: 12,
        symbol: "IBIT",
        name: "iShares Bitcoin Trust",
        units: 10,
        openRate: 40,
        openTimestamp: "2025-01-11T00:10:00Z",
        leverage: 1,
        settlementType: "cfd",
        direction: "long",
        assetType: "ETF",
      },
      "eToro",
      skipped,
    );
    expect(row?.Symbol).toBe("IBIT");
    expect(skipped.cfd).toBe(0);
  });

  it("keeps ETFs when the catalog says ETFs, CFDs, or Exchange Traded Funds", () => {
    const skipped = emptyEtoroSkipCounts();
    const base = {
      units: 5,
      openRate: 100,
      openTimestamp: "2025-01-11T00:10:00Z",
      leverage: 1 as const,
      settlementType: "cfd",
      direction: "long" as const,
    };
    expect(
      mapEtoroApiOpenPosition(
        {
          ...base,
          positionId: 21,
          symbol: "VWCE",
          name: "Vanguard FTSE All-World UCITS ETF",
          assetType: "ETFs",
        },
        "eToro",
        skipped,
      )?.Symbol,
    ).toBe("VWCE");
    expect(
      mapEtoroApiOpenPosition(
        {
          ...base,
          positionId: 22,
          symbol: "IBIT",
          name: "iShares Bitcoin Trust",
          assetType: "CFDs",
        },
        "eToro",
        skipped,
      )?.Symbol,
    ).toBe("IBIT");
    expect(
      mapEtoroApiOpenPosition(
        {
          ...base,
          positionId: 23,
          symbol: "SPY",
          name: "SPDR S&P 500 ETF Trust",
          assetType: "Exchange Traded Funds",
        },
        "eToro",
        skipped,
      )?.Symbol,
    ).toBe("SPY");
    expect(skipped.cfd).toBe(0);
  });

  it("keeps leverage-1 stock CFDs that closed history already imports", () => {
    const skipped = emptyEtoroSkipCounts();
    const row = mapEtoroApiOpenPosition(
      {
        positionId: 88,
        symbol: "CLSK",
        units: 800,
        openRate: 7.49,
        openTimestamp: "2025-02-25T00:00:00Z",
        leverage: 1,
        settlementType: "cfd",
        direction: "long",
        assetType: "Stocks",
      },
      "eToro",
      skipped,
    );
    expect(row?.Symbol).toBe("CLSK");
    expect(skipped.cfd).toBe(0);
  });

  it("emits the CSV open-leg Buy from the vendor fill", () => {
    const skipped = emptyEtoroSkipCounts();
    const row = mapEtoroApiOpenPosition(
      {
        positionId: 1000000104,
        symbol: "AAPL",
        name: "Apple",
        units: 0.05,
        openRate: 2000,
        openTimestamp: "2026-07-01T13:45:00Z",
        leverage: 1,
        settlementType: "real",
        direction: "long",
        currency: "USD",
      },
      "eToro",
      skipped,
    );
    expect(row?.Type).toBe("Buy");
    expect(row?.["External Ref"]).toBe("etoro:pos:1000000104:open");
    expect(row?.Qty).toBeCloseTo(0.05);
    expect(skipped).toEqual(emptyEtoroSkipCounts());
  });

  it("does not emit a qty-only Buy when openRate is missing", () => {
    const skipped = emptyEtoroSkipCounts();
    expect(
      mapEtoroApiOpenPosition(
        {
          positionId: 7,
          symbol: "AAPL",
          units: 1,
          openTimestamp: "2026-07-01T13:45:00Z",
          leverage: 1,
          settlementType: "real",
          direction: "long",
          assetType: "Stocks",
        },
        "eToro",
        skipped,
      ),
    ).toBeNull();
    expect(skipped.unmapped).toBe(1);
  });

  it("counts gap qty only for fills that can persist", () => {
    const catalog = new Map([
      [1, { symbol: "AAPL", assetType: "Stocks" }],
      [2, { symbol: "AAPL", assetType: "Stocks" }],
    ]);
    expect(
      ingestibleOpenQty(
        {
          instruments: [
            {
              instrumentId: 1,
              positions: [
                {
                  positionId: 1,
                  units: 2,
                  openRate: 10,
                  openTime: "2026-07-01T13:45:00Z",
                  leverage: 1,
                  settlementType: "real",
                  direction: "long",
                },
              ],
            },
            {
              instrumentId: 2,
              positions: [
                {
                  positionId: 2,
                  units: 5,
                  leverage: 1,
                  settlementType: "real",
                  direction: "long",
                },
              ],
            },
          ],
        },
        catalog,
      ),
    ).toBe(2);
  });

  it("books Bitcoin Cash CFDs as BCH.CFD, not BTC.CFD", () => {
    const skipped = emptyEtoroSkipCounts();
    const row = mapEtoroApiOpenPosition(
      {
        positionId: 11,
        symbol: "BCH",
        name: "Bitcoin Cash",
        units: 1,
        openRate: 400,
        openTimestamp: "2025-01-11T00:10:00Z",
        leverage: 1,
        settlementType: "cfd",
        direction: "long",
        assetType: "Crypto",
      },
      "eToro",
      skipped,
    );
    expect(row?.Symbol).toBe("BCH.CFD");
    expect(skipped.cfd).toBe(0);
  });

  it("books lev-1 GOLD CFDs as GOLD.CFD for the equities table", () => {
    const skipped = emptyEtoroSkipCounts();
    const row = mapEtoroApiOpenPosition(
      {
        positionId: 9,
        symbol: "GOLD",
        units: 1,
        openRate: 10,
        openTimestamp: "2026-07-01T13:45:00Z",
        leverage: 1,
        settlementType: "cfd",
        assetType: "Commodities",
      },
      "eToro",
      skipped,
    );
    expect(row?.Symbol).toBe("GOLD.CFD");
    expect(row?.Name).toBe("GOLD CFD");
    expect(skipped.cfd).toBe(0);
  });

  it("books GOLD in closed history when the catalog left assetType empty", () => {
    const skipped = emptyEtoroSkipCounts();
    const rows = mapEtoroApiClosedTrade(
      {
        positionId: 9,
        leverage: 1,
        openRate: 10,
        closeRate: 11,
        openTimestamp: "2026-01-01T00:00:00Z",
        closeTimestamp: "2026-02-01T00:00:00Z",
        units: 1,
        symbol: "GOLD",
      },
      "eToro",
      skipped,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]?.Symbol).toBe("GOLD.CFD");
    expect(rows[1]?.Type).toBe("Sell");
    expect(skipped.cfd).toBe(0);
  });

  it("books GOLD CFD when the catalog left assetType empty", () => {
    const skipped = emptyEtoroSkipCounts();
    const row = mapEtoroApiOpenPosition(
      {
        positionId: 9,
        symbol: "GOLD",
        units: 1,
        openRate: 10,
        openTimestamp: "2026-07-01T13:45:00Z",
        leverage: 1,
        settlementType: "cfd",
      },
      "eToro",
      skipped,
    );
    expect(row?.Symbol).toBe("GOLD.CFD");
    expect(skipped.cfd).toBe(0);
  });

  it("does not invent a Buy when crypto history has no booked open", () => {
    const skipped = emptyEtoroSkipCounts();
    expect(
      mapEtoroApiClosedTrade(
        {
          positionId: 1,
          leverage: 1,
          openRate: 100,
          closeRate: 110,
          openTimestamp: "2025-08-14T22:02:00Z",
          closeTimestamp: "2026-01-01T00:00:00Z",
          units: 0.14,
          symbol: "BTC",
          assetType: "Crypto",
        },
        "eToro",
        skipped,
      ),
    ).toEqual([]);
    expect(skipped.cfd).toBe(1);
  });

  it("emits Buy+Sell for lev-1 stock CFDs in closed history without settlement", () => {
    const skipped = emptyEtoroSkipCounts();
    const rows = mapEtoroApiClosedTrade(
      {
        positionId: 88,
        leverage: 1,
        openRate: 7.49,
        closeRate: 8.1,
        openTimestamp: "2025-02-25T00:00:00Z",
        closeTimestamp: "2025-06-01T00:00:00Z",
        units: 800,
        symbol: "CLSK",
        assetType: "Stocks",
      },
      "eToro",
      skipped,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]?.Type).toBe("Buy");
    expect(rows[1]?.Type).toBe("Sell");
    expect(skipped.cfd).toBe(0);
  });

  it("skips closed shorts from isBuy false", () => {
    const skipped = emptyEtoroSkipCounts();
    expect(
      mapEtoroApiClosedTrade(
        {
          positionId: 12,
          leverage: 1,
          isBuy: false,
          direction: "short",
          openRate: 150,
          closeRate: 140,
          openTimestamp: "2026-01-15T10:00:00Z",
          closeTimestamp: "2026-02-20T16:00:00Z",
          units: 10,
          symbol: "AAPL",
          assetType: "Stocks",
        },
        "eToro",
        skipped,
      ),
    ).toEqual([]);
    expect(skipped.cfd).toBe(1);
  });
});

describe("parseEtoroInstrumentDisplay", () => {
  it("maps symbolFull from the display catalog", () => {
    const types = parseEtoroInstrumentTypes({
      instrumentTypes: [
        { instrumentTypeID: 5, instrumentTypeDescription: "Stocks" },
      ],
    });
    const catalog = parseEtoroInstrumentDisplay(
      {
        instrumentDisplayDatas: [
          {
            instrumentID: 1001,
            instrumentDisplayName: "Apple",
            instrumentTypeID: 5,
            symbolFull: "AAPL",
          },
        ],
      },
      types,
    );
    expect(catalog.get(1001)?.symbol).toBe("AAPL");
    expect(catalog.get(1001)?.assetType).toBe("Stocks");
  });
});

describe("etoroIsoDateOnly", () => {
  it("strips timestamps from drizzle date values", () => {
    expect(etoroIsoDateOnly("2023-08-27T00:00:00.000Z")).toBe("2023-08-27");
  });
});

describe("etoroHistoryWindowsToFetch", () => {
  it("always includes the latest window plus an older cursor", () => {
    expect(
      etoroHistoryWindowsToFetch({
        todayIso: "2026-08-23",
        cursorMinDate: "2023-08-27T00:00:00.000Z",
      }),
    ).toEqual(["2025-08-24", "2023-08-27"]);
  });
});

describe("etoroNextHistoryMinDate", () => {
  it("walks one vendor window back", () => {
    expect(
      etoroNextHistoryMinDate({
        todayIso: "2026-08-23",
        cursorMinDate: null,
      }),
    ).toBe("2025-08-24");
    expect(
      etoroNextHistoryMinDate({
        todayIso: "2026-08-23",
        cursorMinDate: "2015-02-01",
      }),
    ).toBe("2015-01-01");
    expect(
      etoroNextHistoryMinDate({
        todayIso: "2026-08-23",
        cursorMinDate: "2015-01-01",
      }),
    ).toBeNull();
  });
});

describe("etoroHistoryCursorAfterFetch", () => {
  const todayIso = "2026-08-23";
  const latest = "2025-08-24";
  const older = "2024-08-26";

  it("walks back after the first window completes, even with unmapped skips", () => {
    expect(
      etoroHistoryCursorAfterFetch({
        todayIso,
        previousCursor: null,
        plannedWindows: [latest],
        completedOldest: latest,
      }),
    ).toBe("2024-08-25");
  });

  it("keeps the unfinished older window", () => {
    expect(
      etoroHistoryCursorAfterFetch({
        todayIso,
        previousCursor: older,
        plannedWindows: [latest, older],
        completedOldest: latest,
      }),
    ).toBe(older);
  });

  it("walks past the oldest completed pair", () => {
    expect(
      etoroHistoryCursorAfterFetch({
        todayIso,
        previousCursor: older,
        plannedWindows: [latest, older],
        completedOldest: older,
      }),
    ).toBe("2023-08-28");
  });

  it("keeps the previous cursor when no window finished", () => {
    expect(
      etoroHistoryCursorAfterFetch({
        todayIso,
        previousCursor: older,
        plannedWindows: [latest, older],
        completedOldest: null,
      }),
    ).toBe(older);
  });
});

describe("collectEtoroHistoryWindows", () => {
  const todayIso = "2026-08-23";
  const latest = "2025-08-24";
  const older = "2024-08-26";

  function pageOf(minDate: string, page: number, size: number) {
    return Array.from({ length: size }, (_, i) => ({
      positionId: `${minDate}-${page}-${i}`,
      closeTimestamp: `${minDate}T00:00:00Z`,
    }));
  }

  it("does not mark a window complete when the page cap is hit", async () => {
    const result = await collectEtoroHistoryWindows({
      windows: [latest, older],
      deadlineMs: Number.POSITIVE_INFINITY,
      maxPagesPerWindow: 3,
      pageSize: 2,
      fetchPage: async (minDate, page, size) =>
        minDate === latest && page === 1
          ? pageOf(minDate, page, 1)
          : pageOf(minDate, page, size),
    });
    expect(result.partial).toBe(true);
    expect(result.completedOldest).toBe(latest);
    expect(result.stoppedCode).toBe("PAGE_CAP");
    expect(result.stoppedMinDate).toBe(older);
    expect(
      etoroHistoryCursorAfterFetch({
        todayIso,
        previousCursor: older,
        plannedWindows: [latest, older],
        completedOldest: result.completedOldest,
      }),
    ).toBe(older);
  });

  it("pages past the old 20-page cap until a short page", async () => {
    const result = await collectEtoroHistoryWindows({
      windows: [latest],
      deadlineMs: Number.POSITIVE_INFINITY,
      pageSize: 2,
      fetchPage: async (minDate, page, size) =>
        pageOf(minDate, page, page < 25 ? size : 0),
    });
    expect(result.partial).toBe(false);
    expect(result.completedOldest).toBe(latest);
    expect(result.trades).toHaveLength(48);
  });

  it("stops at the deadline without completing the window", async () => {
    let clock = 0;
    const result = await collectEtoroHistoryWindows({
      windows: [latest],
      deadlineMs: 2,
      now: () => clock,
      pageSize: 2,
      fetchPage: async (minDate, page, size) => {
        clock += 1;
        return pageOf(minDate, page, size);
      },
    });
    expect(result.partial).toBe(true);
    expect(result.completedOldest).toBeNull();
    expect(result.stoppedCode).toBe("DEADLINE");
  });

  it("returns partial on a vendor error after progress, throws before", async () => {
    const partial = await collectEtoroHistoryWindows({
      windows: [latest],
      deadlineMs: Number.POSITIVE_INFINITY,
      pageSize: 2,
      fetchPage: async (minDate, page, size) => {
        if (page === 2) throw new Error("ETORO_HTTP_500");
        return pageOf(minDate, page, size);
      },
    });
    expect(partial.partial).toBe(true);
    expect(partial.stoppedCode).toBe("ETORO_HTTP_500");
    await expect(
      collectEtoroHistoryWindows({
        windows: [latest],
        deadlineMs: Number.POSITIVE_INFINITY,
        fetchPage: async () => {
          throw new Error("ETORO_HTTP_401");
        },
      }),
    ).rejects.toThrow("ETORO_HTTP_401");
  });
});
