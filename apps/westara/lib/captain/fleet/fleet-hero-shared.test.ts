import { describe, expect, it } from "vitest";

import {
  FLEET_CONTRIBUTION_RANK_SESSIONS,
  fleetAllocationSegments,
  fleetContributionBars,
  fleetContributionDisplay,
  fleetContributionRankMoves,
  fleetContributionWidthPct,
  fleetContributionWindow,
  fleetHeroFigures,
  fleetSleeveFilterShares,
  statementSleeveContributionSources,
} from "@/lib/captain/fleet/fleet-hero-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";

function row(overrides: Partial<FleetRow> = {}): FleetRow {
  return {
    id: "holding-1",
    symbol: "AAPL",
    name: "Apple",
    accountId: "acct-1",
    accountName: "Broker",
    accountColor: null,
    ownerLabel: null,
    assetClass: "us_equity",
    currency: "EUR",
    quantity: 10,
    avgCost: 100,
    costBasis: 1000,
    lastPrice: 110,
    marketValue: 1100,
    unrealizedPnl: 100,
    unrealizedPct: 10,
    sharePnl: 10,
    lastPurchaseDate: null,
    dayChangePct: null,
    weightPct: null,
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
    priceUpdatedAt: null,
    ...overrides,
  };
}

describe("fleetHeroFigures", () => {
  it("keeps cash out of unrealised, value, and cost", () => {
    const figures = fleetHeroFigures({
      equities: [row({ unrealizedPnl: 80, marketValue: 500, costBasis: 420 })],
      btc: [
        row({
          id: "btc",
          symbol: "BTC",
          assetClass: "crypto",
          unrealizedPnl: -30,
          marketValue: 200,
          costBasis: 230,
        }),
      ],
      cash: [
        row({
          id: "cash",
          symbol: "EUR",
          assetClass: "cash",
          unrealizedPnl: 0,
          marketValue: 40,
          costBasis: 40,
        }),
      ],
    });

    expect(figures.unrealizedPnl).toBe(50);
    expect(figures.marketValue).toBe(700);
    expect(figures.costBasis).toBe(650);
    expect(figures.unrealizedPct).toBeCloseTo((50 / 650) * 100, 6);
    expect(figures.cashValue).toBe(40);
    expect(figures.hasCash).toBe(true);
  });
});

describe("fleetContributionBars", () => {
  it("sorts by contribution and scales gains and losses on opposite sides", () => {
    const bars = fleetContributionBars([
      row({ id: "loss", name: "Loss", unrealizedPnl: -40 }),
      row({ id: "gain", name: "Gain", unrealizedPnl: 80 }),
      row({
        id: "cash",
        name: "Cash",
        assetClass: "cash",
        unrealizedPnl: 0,
      }),
    ]);

    expect(bars.map((bar) => bar.id)).toEqual(["gain", "loss"]);
    expect(bars[0]?.side).toBe("gain");
    expect(bars[0]?.widthPct).toBe(70);
    expect(bars[1]?.side).toBe("loss");
    expect(bars[1]?.widthPct).toBe(fleetContributionWidthPct(-40, 80));
    expect(bars[1]?.widthPct).toBe(15);
  });

  it("names a repeated title with its account", () => {
    const bars = fleetContributionBars([
      row({ id: "a", name: "Apple", accountName: "One", unrealizedPnl: 10 }),
      row({ id: "b", name: "Apple", accountName: "Two", unrealizedPnl: 5 }),
    ]);
    expect(bars.map((bar) => bar.label)).toEqual([
      "Apple · One",
      "Apple · Two",
    ]);
  });
});

describe("fleetContributionWindow", () => {
  it("keeps five gains and folds the smaller gains into Weitere", () => {
    const bars = fleetContributionBars(
      Array.from({ length: 12 }, (_, index) =>
        row({
          id: `p-${index}`,
          name: `Name ${String(index).padStart(2, "0")}`,
          unrealizedPnl: 120 - index * 10,
        }),
      ),
    );
    const windowed = fleetContributionWindow(bars);
    expect(windowed.visible).toHaveLength(5);
    expect(windowed.visible.map((bar) => bar.id)).toEqual(
      bars.slice(0, 5).map((bar) => bar.id),
    );
    expect(windowed.rest?.pnl).toBe(
      bars.slice(5).reduce((sum, bar) => sum + bar.pnl, 0),
    );
    expect(windowed.rest?.side).toBe("gain");
    expect(windowed.rest?.widthPct).toBeLessThanOrEqual(70);
    // The row names how many positions it nets ("7 other positions").
    expect(windowed.rest?.count).toBe(7);
  });

  it("keeps the five largest losses even when gains fill the old top ten", () => {
    const gains = Array.from({ length: 6 }, (_, index) =>
      row({
        id: `g-${index}`,
        name: `Gain ${index}`,
        unrealizedPnl: 600 - index * 10,
      }),
    );
    const losses = Array.from({ length: 6 }, (_, index) =>
      row({
        id: `l-${index}`,
        name: `Loss ${index}`,
        unrealizedPnl: -100 - index * 50,
      }),
    );
    const bars = fleetContributionBars([...gains, ...losses]);
    const windowed = fleetContributionWindow(bars);
    const visibleIds = windowed.visible.map((bar) => bar.id);

    expect(visibleIds).toContain("l-5");
    expect(visibleIds).not.toContain("l-0");
    expect(visibleIds).not.toContain("g-5");
    expect(visibleIds.filter((id) => id.startsWith("g-"))).toHaveLength(5);
    expect(visibleIds.filter((id) => id.startsWith("l-"))).toHaveLength(5);
    expect(windowed.rest?.pnl).toBe(450);
    expect(windowed.rest?.side).toBe("gain");
  });

  it("puts Weitere between the gains and the losses", () => {
    const many = fleetContributionBars([
      ...Array.from({ length: 6 }, (_, index) =>
        row({
          id: `g-${index}`,
          name: `Gain ${index}`,
          unrealizedPnl: 100 - index,
        }),
      ),
      row({ id: "loss", name: "Loss", unrealizedPnl: -20 }),
    ]);
    expect(fleetContributionDisplay(many).map((bar) => bar.id)).toEqual([
      "g-0",
      "g-1",
      "g-2",
      "g-3",
      "g-4",
      "rest",
      "loss",
    ]);
  });

  it("does not add Weitere when each side already fits", () => {
    const bars = fleetContributionBars([
      row({ id: "only", unrealizedPnl: 10 }),
    ]);
    expect(fleetContributionWindow(bars).rest).toBeNull();
    expect(fleetContributionDisplay(bars).map((bar) => bar.id)).toEqual([
      "only",
    ]);
  });
});

function closesAbout60Days(thenClose: number, now: number): number[] {
  const series = Array.from(
    { length: FLEET_CONTRIBUTION_RANK_SESSIONS + 1 },
    () => now,
  );
  series[0] = thenClose;
  return series;
}

describe("fleetContributionRankMoves", () => {
  it("counts places moved against the close about 60 days ago", () => {
    const moves = fleetContributionRankMoves([
      row({
        id: "rose",
        name: "Rose",
        unrealizedPnl: 100,
        marketValue: 200,
        sparklineCloses: closesAbout60Days(50, 100),
      }),
      row({
        id: "fell",
        name: "Fell",
        unrealizedPnl: 40,
        marketValue: 150,
        sparklineCloses: closesAbout60Days(80, 80),
      }),
    ]);

    expect(moves.get("rose")).toBe(1);
    expect(moves.get("fell")).toBe(-1);
  });

  it("stays quiet when the price path does not change the order", () => {
    const series = Array.from({ length: 80 }, () => 20);
    const moves = fleetContributionRankMoves([
      row({
        id: "a",
        unrealizedPnl: 80,
        marketValue: 100,
        costBasis: 1,
        sparklineCloses: series,
      }),
      row({
        id: "b",
        name: "B",
        unrealizedPnl: 10,
        marketValue: 40,
        sparklineCloses: series,
      }),
    ]);

    expect(moves.size).toBe(0);
  });

  it("does not treat a short series as 60 days", () => {
    const short = [10, 40, 80];
    const moves = fleetContributionRankMoves([
      row({
        id: "a",
        name: "A",
        unrealizedPnl: 10,
        marketValue: 100,
        sparklineCloses: short,
      }),
      row({
        id: "b",
        name: "B",
        unrealizedPnl: 50,
        marketValue: 100,
        sparklineCloses: short,
      }),
    ]);

    expect(moves.size).toBe(0);
  });

  it("skips cash and a row that cannot be marked", () => {
    const moves = fleetContributionRankMoves([
      row({
        id: "priced",
        name: "Priced",
        unrealizedPnl: 30,
        marketValue: 100,
        sparklineCloses: closesAbout60Days(1, 10),
      }),
      row({
        id: "blank",
        name: "Blank",
        unrealizedPnl: 20,
        marketValue: null,
        sparklineCloses: closesAbout60Days(1, 10),
      }),
      row({
        id: "cash",
        name: "Cash",
        assetClass: "cash",
        unrealizedPnl: 0,
        marketValue: 10,
        sparklineCloses: closesAbout60Days(1, 10),
      }),
    ]);

    expect(moves.get("priced")).toBe(1);
    expect(moves.has("blank")).toBe(false);
    expect(moves.has("cash")).toBe(false);
  });
});

describe("fleetSleeveFilterShares", () => {
  it("snaps a full book to 100", () => {
    const shares = fleetSleeveFilterShares(
      { equities: 969, cash: 2, btc: 29 },
      1000,
    );
    const sum = shares.equities + shares.cash + shares.btc;
    expect(Math.round(sum * 10) / 10).toBe(100);
    expect(shares.equities).toBeGreaterThan(shares.btc);
    expect(shares.btc).toBeGreaterThan(shares.cash);
    expect(shares.xbt).toBe(0);
  });

  it("keeps a signed share when a sleeve is negative", () => {
    const shares = fleetSleeveFilterShares(
      { equities: 1000, cash: -100, btc: 0 },
      900,
    );
    expect(shares.equities).toBeCloseTo(111.1, 5);
    expect(shares.cash).toBeCloseTo(-11.1, 5);
    expect(shares.btc).toBe(0);
    expect(shares.xbt).toBe(0);
  });

  it("does not stretch a filtered sleeve to 100", () => {
    const shares = fleetSleeveFilterShares(
      { equities: 200, cash: 0, btc: 0 },
      1000,
    );
    expect(shares.equities).toBe(20);
    expect(shares.cash).toBe(0);
    expect(shares.btc).toBe(0);
    expect(shares.xbt).toBe(0);
  });

  it("uses a four-way split when XBT has weight", () => {
    const shares = fleetSleeveFilterShares(
      { equities: 700, cash: 100, btc: 100, xbt: 100 },
      1000,
    );
    expect(shares.equities + shares.cash + shares.btc + shares.xbt).toBeCloseTo(
      100,
      5,
    );
    expect(shares.xbt).toBeGreaterThan(0);
    expect(shares.xbt).toBe(shares.btc);
  });

  it("snaps Endwerte into a full book that adds to 100", () => {
    const shares = fleetSleeveFilterShares(
      { equities: 500, cash: 100, btc: 100, statement: 300 },
      1000,
    );
    const sum =
      shares.equities +
      shares.cash +
      shares.btc +
      shares.xbt +
      shares.statement;
    expect(sum).toBeCloseTo(100, 5);
    expect(shares.statement).toBeGreaterThan(0);
  });
});

describe("fleetAllocationSegments", () => {
  it("keeps tab order and drops empty sleeves", () => {
    const segments = fleetAllocationSegments(
      { equities: 640, cash: 73, btc: 287, statement: 0 },
      1000,
    );
    expect(segments.map((segment) => segment.id)).toEqual([
      "equities",
      "cash",
      "btc",
    ]);
    expect(segments.map((segment) => segment.weightPct)).toEqual([
      64, 7.3, 28.7,
    ]);
  });

  it("matches the sleeve tab shares", () => {
    const values = { equities: 512.4, cash: 33.3, btc: 120, statement: 50 };
    const shares = fleetSleeveFilterShares(values, 715.7);
    for (const segment of fleetAllocationSegments(values, 715.7)) {
      expect(segment.weightPct).toBe(shares[segment.id]);
    }
  });

  it("is empty without a positive total", () => {
    expect(
      fleetAllocationSegments({ equities: 0, cash: 0, btc: 0 }, 0),
    ).toEqual([]);
  });
});

describe("statementSleeveContributionSources", () => {
  it("maps included cost-tracked Fonds sleeves and omits excluded or costless sleeves", () => {
    const sources = statementSleeveContributionSources([
      {
        id: "s1",
        label: "UniRak Konservativ",
        externalRef: "DE000A0M80G4",
        accountName: "Fonds Depot",
        includeInTotal: true,
        valueBase: 1_222,
        costBasisBase: 1_000,
      },
      {
        id: "s2",
        label: "Excluded sleeve",
        accountName: "Fonds Depot",
        includeInTotal: false,
        valueBase: 500,
        costBasisBase: 400,
      },
      {
        id: "s3",
        label: "No cost basis",
        accountName: "Fonds Depot",
        includeInTotal: true,
        valueBase: 500,
        costBasisBase: null,
      },
    ]);
    expect(sources).toEqual([
      {
        id: "s1",
        symbol: "DE000A0M80G4",
        name: "UniRak Konservativ",
        accountName: "Fonds Depot",
        unrealizedPnl: 222,
        assetClass: "other",
        marketValue: 1_222,
        sparklineCloses: [],
      },
    ]);
  });
});
