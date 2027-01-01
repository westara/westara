import { describe, expect, it } from "vitest";

import { tradableMoversFromFleetRows } from "@/lib/captain/bridge/bridge-day-movers-shared";
import {
  buildBridgeDayDrivers,
  resolveQuotedBridgeDayChange,
} from "@/lib/captain/bridge/bridge-shared";

type Row = Parameters<typeof tradableMoversFromFleetRows>[0][number];

function row(over: Partial<Row> & { symbol: string }): Row {
  return {
    id: over.symbol,
    accountId: "depot",
    name: over.symbol,
    assetClass: "us_equity",
    pricingTicker: over.symbol,
    quoteMode: "market",
    marketValue: 11_000,
    dayChangePct: 10,
    priceUpdatedAt: null,
    momentum: { score: null },
    ...over,
  };
}

const US = row({ symbol: "NVDA" });
const EU = row({
  symbol: "SAP",
  assetClass: "eu_equity",
  pricingTicker: "XETR:SAP",
});
const BTC = row({
  symbol: "BTC",
  assetClass: "bitcoin",
  pricingTicker: null,
  marketValue: 9_000,
  dayChangePct: -10,
});

function pctBySymbol(rows: Row[], timeZone: string, nowIso: string) {
  return Object.fromEntries(
    tradableMoversFromFleetRows(rows, timeZone, new Date(nowIso)).map((m) => [
      m.symbol,
      m.changePct,
    ]),
  );
}

describe("tradableMoversFromFleetRows", () => {
  it("does not call Friday's share move Heute on a Saturday; coins still move", () => {
    const now = "2026-12-12T10:00:00+01:00";
    expect(pctBySymbol([US, EU, BTC], "Europe/Berlin", now)).toEqual({
      NVDA: 0,
      SAP: 0,
      BTC: -10,
    });
    const movers = tradableMoversFromFleetRows(
      [US, EU, BTC],
      "Europe/Berlin",
      new Date(now),
    );
    const day = resolveQuotedBridgeDayChange({ movers, totalAum: 31_000 });
    expect(day?.dayChange).toBeCloseTo(-1_000);
    expect(
      buildBridgeDayDrivers(movers, { totalAum: 31_000, dayChange: -1_000 })
        ?.symbols,
    ).toEqual(["BTC"]);
  });

  it("a book of shares stands at 0 on Sunday instead of disappearing", () => {
    const movers = tradableMoversFromFleetRows(
      [US, EU],
      "Europe/Berlin",
      new Date("2026-12-13T12:00:00+01:00"),
    );
    expect(resolveQuotedBridgeDayChange({ movers, totalAum: 22_000 })).toEqual({
      dayChange: 0,
      dayChangePct: 0,
    });
  });

  it("counts each market once it has opened on the captain's day", () => {
    // Thursday 10:00 Berlin: Xetra trades, New York's quote is Wednesday's.
    expect(
      pctBySymbol([US, EU], "Europe/Berlin", "2026-12-10T10:00:00+01:00"),
    ).toEqual({ NVDA: 0, SAP: 10 });
    // 17:00 Berlin: both trade.
    expect(
      pctBySymbol([US, EU], "Europe/Berlin", "2026-12-10T17:00:00+01:00"),
    ).toEqual({ NVDA: 10, SAP: 10 });
    // 23:30 Berlin: both closed, still the same day.
    expect(
      pctBySymbol([US, EU], "Europe/Berlin", "2026-12-10T23:30:00+01:00"),
    ).toEqual({ NVDA: 10, SAP: 10 });
    // 00:30 Berlin: a new day.
    expect(
      pctBySymbol([US, EU], "Europe/Berlin", "2026-12-11T00:30:00+01:00"),
    ).toEqual({ NVDA: 0, SAP: 0 });
  });

  it("uses the captain's zone, not Berlin's", () => {
    // Friday 00:30 Berlin is still Thursday 18:30 in New York.
    const now = "2026-12-11T00:30:00+01:00";
    expect(pctBySymbol([US], "Europe/Berlin", now)).toEqual({ NVDA: 0 });
    expect(pctBySymbol([US], "America/New_York", now)).toEqual({ NVDA: 10 });
    // Friday 10:00 Tokyo: New York closed at 06:00 this morning.
    expect(
      pctBySymbol([US], "Asia/Tokyo", "2026-12-11T10:00:00+09:00"),
    ).toEqual({ NVDA: 10 });
  });

  it("a quote fetched before the bell is still yesterday's after it", () => {
    const now = "2026-12-10T09:25:00+01:00";
    const early = { ...EU, priceUpdatedAt: "2026-12-10T08:58:00+01:00" };
    const fresh = { ...EU, priceUpdatedAt: "2026-12-10T09:20:00+01:00" };
    expect(pctBySymbol([early], "Europe/Berlin", now)).toEqual({ SAP: 0 });
    expect(pctBySymbol([fresh], "Europe/Berlin", now)).toEqual({ SAP: 10 });
    // An old holding stamp cannot hide a mark that is known to be fresh.
    const old = { ...EU, priceUpdatedAt: "2026-12-08T12:00:00+01:00" };
    expect(
      pctBySymbol([old], "Europe/Berlin", "2026-12-10T15:00:00+01:00"),
    ).toEqual({ SAP: 10 });
  });

  it("leaves out rows without a mark and statement funds", () => {
    expect(
      tradableMoversFromFleetRows(
        [
          row({ symbol: "A", dayChangePct: null }),
          row({ symbol: "B", quoteMode: "statement" }),
          row({ symbol: "C", marketValue: 0 }),
        ],
        "Europe/Berlin",
        new Date("2026-12-10T17:00:00+01:00"),
      ),
    ).toEqual([]);
  });

  it("follows the vendor's trade time over opening hours, so holidays stand still", () => {
    // Friday 25 December 2026, 17:00 Berlin: a weekday, both markets shut.
    const now = "2026-12-25T17:00:00+01:00";
    const us = { ...US, marketTime: "2026-12-24T18:00:00.000Z" };
    const eu = { ...EU, marketTime: "2026-12-23T16:35:00.000Z" };
    expect(pctBySymbol([us, eu], "Europe/Berlin", now)).toEqual({
      NVDA: 0,
      SAP: 0,
    });
    // Without it, opening hours are all there is.
    expect(pctBySymbol([US], "Europe/Berlin", now)).toEqual({ NVDA: 10 });
  });

  it("reads the trade time in the captain's zone", () => {
    // Thursday's New York close is already Friday in Tokyo.
    const us = { ...US, marketTime: "2026-12-10T21:00:00.000Z" };
    expect(
      pctBySymbol([us], "Asia/Tokyo", "2026-12-11T10:00:00+09:00"),
    ).toEqual({ NVDA: 10 });
    expect(
      pctBySymbol([us], "Europe/Berlin", "2026-12-11T02:00:00+01:00"),
    ).toEqual({ NVDA: 0 });
  });

  it("a coin needs no trade time, and an unreadable one is ignored", () => {
    const now = "2026-12-10T17:00:00+01:00";
    expect(
      pctBySymbol(
        [
          { ...BTC, marketTime: "2026-12-01T00:00:00.000Z" },
          { ...US, marketTime: "soon" },
        ],
        "Europe/Berlin",
        now,
      ),
    ).toEqual({ BTC: -10, NVDA: 10 });
  });
});
