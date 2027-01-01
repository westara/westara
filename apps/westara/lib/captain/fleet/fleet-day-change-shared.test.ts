import { describe, expect, it } from "vitest";

import { resolveBridgeDayChange } from "@/lib/captain/bridge/bridge-shared";
import {
  buildFleetDayChangeBySymbol,
  buildFleetMarketTimeBySymbol,
  computeSleeveDayChange,
  estimateSleeveRowDayChange,
  fleetHoldingDayChangePct,
  fleetHoldingDayMark,
} from "@/lib/captain/fleet/fleet-day-change-shared";

describe("computeSleeveDayChange", () => {
  it("returns null when no visible row has a mark", () => {
    expect(computeSleeveDayChange([])).toBeNull();
    expect(
      computeSleeveDayChange([
        { marketValue: 10_000, dayChangePct: null },
        { marketValue: 0, dayChangePct: 1.5 },
      ]),
    ).toBeNull();
  });

  it("backs out prior sleeve value so +€1k on €11k is +10%", () => {
    expect(
      computeSleeveDayChange([{ marketValue: 11_000, dayChangePct: 10 }]),
    ).toEqual({
      dayChange: expect.closeTo(1_000, 6),
      dayChangePct: expect.closeTo(10, 6),
    });
  });

  it("shows a real flat day when every mark is 0", () => {
    expect(
      computeSleeveDayChange([
        { marketValue: 8_000, dayChangePct: 0 },
        { marketValue: 2_000, dayChangePct: 0 },
      ]),
    ).toEqual({ dayChange: 0, dayChangePct: 0 });
  });

  it("treats missing marks as 0 € and keeps them in the sleeve denominator", () => {
    const result = computeSleeveDayChange([
      { marketValue: 11_000, dayChangePct: 10 },
      { marketValue: 5_000, dayChangePct: null },
    ]);
    expect(result).not.toBeNull();
    expect(result?.dayChange).toBeCloseTo(1_000, 6);
    // Prior sleeve = 16_000 − 1_000; not the marked-only 10%.
    expect(result?.dayChangePct).toBeCloseTo((1_000 / 15_000) * 100, 6);
  });

  it("weights mixed equity marks the same as Bridge", () => {
    const rows = [
      { marketValue: 11_000, dayChangePct: 10 },
      { marketValue: 9_000, dayChangePct: -10 },
    ];
    const sleeve = computeSleeveDayChange(rows);
    const bridge = resolveBridgeDayChange({
      movers: rows.map((row) => ({
        marketValue: row.marketValue,
        changePct: row.dayChangePct,
      })),
      totalAum: 20_000,
    });
    expect(sleeve?.dayChange).toBeCloseTo(bridge.dayChange, 6);
    expect(sleeve?.dayChangePct).toBeCloseTo(bridge.dayChangePct, 6);
    expect(sleeve?.dayChange).toBeCloseTo(0, 6);
  });

  it("rolls BTC wallets that share the same 24h mark into one sleeve %", () => {
    const result = computeSleeveDayChange([
      { marketValue: 10_000, dayChangePct: 2 },
      { marketValue: 20_000, dayChangePct: 2 },
    ]);
    expect(result?.dayChange).toBeCloseTo((30_000 * 2) / 102, 6);
    expect(result?.dayChangePct).toBeCloseTo(2, 6);
  });
});

describe("estimateSleeveRowDayChange", () => {
  it("returns null when the row has no mark", () => {
    expect(
      estimateSleeveRowDayChange({ marketValue: 11_000, dayChangePct: null }),
    ).toBeNull();
  });

  it("returns 0 for a flat mark or a zero book", () => {
    expect(
      estimateSleeveRowDayChange({ marketValue: 11_000, dayChangePct: 0 }),
    ).toBe(0);
    expect(
      estimateSleeveRowDayChange({ marketValue: 0, dayChangePct: 5 }),
    ).toBe(0);
  });

  it("backs out prior mark so +10% on €11k is +€1k", () => {
    expect(
      estimateSleeveRowDayChange({ marketValue: 11_000, dayChangePct: 10 }),
    ).toBeCloseTo(1_000, 6);
  });
});

describe("buildFleetDayChangeBySymbol", () => {
  const now = Date.parse("2026-10-05T12:00:00Z");
  const fresh = new Date(now - 5 * 60 * 1000);
  const stale = new Date(now - 2 * 60 * 60 * 1000);

  it("lets a fresh listing win when the book symbol is stale", () => {
    const map = buildFleetDayChangeBySymbol(
      [
        {
          symbol: "AMZN",
          assetClass: "eu_equity",
          changePct: "1.4817",
          fetchedAt: stale,
        },
        {
          symbol: "AMZ.DE",
          assetClass: "eu_equity",
          changePct: "0.5615",
          fetchedAt: fresh,
        },
      ],
      now,
    );

    expect(map.has("AMZN:eu_equity")).toBe(false);
    expect(
      fleetHoldingDayChangePct(
        map,
        { symbol: "AMZN", assetClass: "eu_equity" },
        { assetClass: "eu_equity", pricingTicker: "AMZ.DE" },
      ),
    ).toBeCloseTo(0.5615, 4);
  });

  it("reads the ticker when the book symbol has no cache row", () => {
    const map = buildFleetDayChangeBySymbol(
      [
        {
          symbol: "MSTR",
          assetClass: "us_equity",
          changePct: "-3.5416",
          fetchedAt: fresh,
        },
      ],
      now,
    );

    expect(
      fleetHoldingDayChangePct(
        map,
        { symbol: "MSTR.RTH", assetClass: "us_equity" },
        { assetClass: "us_equity", pricingTicker: "MSTR" },
      ),
    ).toBeCloseTo(-3.5416, 4);
  });

  it("keeps a fresh book row when the listing is that symbol", () => {
    const map = buildFleetDayChangeBySymbol(
      [
        {
          symbol: "BTC",
          assetClass: "bitcoin",
          changePct: "1.3119",
          fetchedAt: fresh,
        },
      ],
      now,
    );

    expect(
      fleetHoldingDayChangePct(map, {
        symbol: "BTC",
        assetClass: "bitcoin",
        pricingTicker: "BTC",
      }),
    ).toBeCloseTo(1.3119, 4);
  });
});

describe("fleetHoldingDayMark", () => {
  const now = Date.parse("2026-10-05T12:00:00Z");
  const fresh = new Date(now - 5 * 60 * 1000);
  const stale = new Date(now - 2 * 60 * 60 * 1000);
  const rows = [
    {
      symbol: "AMZN",
      assetClass: "eu_equity",
      changePct: "9",
      fetchedAt: stale,
      marketTime: new Date("2026-10-02T20:00:00Z"),
    },
    {
      symbol: "AMZ.DE",
      assetClass: "eu_equity",
      changePct: "0.5",
      fetchedAt: fresh,
      marketTime: new Date("2026-10-05T11:50:00Z"),
    },
    {
      symbol: "SAP.DE",
      assetClass: "eu_equity",
      changePct: "1",
      fetchedAt: fresh,
      marketTime: null,
    },
  ];
  const marks = {
    dayChangeBySymbol: buildFleetDayChangeBySymbol(rows, now),
    marketTimeBySymbol: buildFleetMarketTimeBySymbol(rows, now),
  };
  const listing = (pricingTicker: string) => ({
    assetClass: "eu_equity",
    pricingTicker,
  });

  it("takes both from the row that prices the holding", () => {
    expect(
      fleetHoldingDayMark(
        marks,
        false,
        { symbol: "AMZN", assetClass: "eu_equity" },
        listing("AMZ.DE"),
      ),
    ).toEqual({ dayChangePct: 0.5, marketTime: "2026-10-05T11:50:00.000Z" });
  });

  it("keeps the day % when the vendor gave no trade time", () => {
    expect(
      fleetHoldingDayMark(
        marks,
        false,
        { symbol: "SAP", assetClass: "eu_equity" },
        listing("SAP.DE"),
      ),
    ).toEqual({ dayChangePct: 1, marketTime: null });
  });

  it("has no day for a statement fund", () => {
    expect(
      fleetHoldingDayMark(
        marks,
        true,
        { symbol: "AMZN", assetClass: "eu_equity" },
        listing("AMZ.DE"),
      ),
    ).toEqual({ dayChangePct: null, marketTime: null });
  });
});
