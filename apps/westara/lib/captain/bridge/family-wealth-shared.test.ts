import { describe, expect, it } from "vitest";

import {
  adjustAumSeriesForCompositionJumps,
  adjustAumTapeForCompositionJumps,
  BRIDGE_NET_WORTH_SERIES_PAD,
  BRIDGE_NET_WORTH_SERIES_VIEW_H,
  BRIDGE_NET_WORTH_SERIES_VIEW_W,
  BRIDGE_NET_WORTH_TREND_FULL_SERIES_MIN,
  type BridgeNetWorthTrend,
  bridgeHeroDayChangePct,
  bridgeInvestedAum,
  bridgeLiveAumSplitFromBook,
  bridgeNetWorthIlliquidOffset,
  bridgeNetWorthMeanY,
  bridgeNetWorthPlotValues,
  bridgeNetWorthPointDelta,
  bridgeNetWorthRecordStartDate,
  bridgeNetWorthScopeForFocus,
  bridgeScopedWealthTotal,
  buildBridgeNetWorthSeriesAreaPath,
  buildBridgeNetWorthSeriesPoints,
  buildBridgeNetWorthSeriesSmoothLinePath,
  buildBridgeNetWorthSeriesStrokeEnd,
  buildFamilyWealthEncouragementLine,
  computeFamilyWealthTrendPct,
  familyWealthHasSignal,
  familyWealthTrendFromTape,
  familyWealthTrendFromValues,
  formatBridgeNetWorthTrendAria,
  formatBridgeNetWorthTrendDirectionWord,
  formatBridgeNetWorthTrendHover,
  formatBridgeNetWorthTrendLabel,
  formatBridgeNetWorthTrendPct,
  formatBridgeNetWorthTrendPeriodLabel,
  formatBridgeNetWorthTrendRangeChip,
  isBridgeNetWorthCompositionJump,
  isBridgeNetWorthTrendSparse,
  listBridgeNetWorthWindows,
  meanBridgeNetWorthValues,
  nearestBridgeNetWorthSeriesIndex,
  offsetBridgeNetWorthTrend,
  overlayLiveBridgeAumTape,
  reconcileStatementMarksOnTape,
  repairBridgeAumTape,
  resolveBridgeNetWorthWindow,
  scopeBridgeAumTape,
  shiftBridgeNetWorthLevels,
  sliceBridgeNetWorthTrend,
} from "@/lib/captain/bridge/family-wealth-shared";
import {
  formatUebersichtDeltaPct,
  summarizeUebersichtRange,
  uebersichtDeltaTone,
} from "@/lib/captain/bridge/uebersicht-header-shared";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";

describe("familyWealthHasSignal", () => {
  it("is true when portfolio or household data exists", () => {
    expect(
      familyWealthHasSignal({ hasPortfolio: true, hasHousehold: false }),
    ).toBe(true);
    expect(
      familyWealthHasSignal({ hasPortfolio: false, hasHousehold: true }),
    ).toBe(true);
    expect(
      familyWealthHasSignal({ hasPortfolio: false, hasHousehold: false }),
    ).toBe(false);
  });
});

describe("computeFamilyWealthTrendPct", () => {
  it("returns percent change between the first and last finite points", () => {
    expect(computeFamilyWealthTrendPct([100_000, 105_000])).toBeCloseTo(5, 4);
    expect(computeFamilyWealthTrendPct([100_000])).toBeNull();
    expect(computeFamilyWealthTrendPct([1_000, -500])).toBeCloseTo(-150, 4);
  });
});

describe("familyWealthTrendFromValues", () => {
  it("builds sparkline metadata for two or more points", () => {
    const result = familyWealthTrendFromValues([90_000, 95_000, 100_000]);
    expect(result.trendDirection).toBe("up");
    expect(result.trendPct).toBeCloseTo(11.11, 1);
    expect(result.sparklinePoints).toContain(",");
  });

  it("does not treat a cash/AIS AUM jump as a 30-day market rally", () => {
    // Quiet tape ~400k, then a +33% snapshot day (card clone / new lots).
    const result = familyWealthTrendFromValues([
      400_000, 401_000, 399_000, 400_500, 494_800,
    ]);
    expect(result.trendPct).not.toBeNull();
    expect(Math.abs(result.trendPct ?? 0)).toBeLessThan(2);
    expect(result.values.at(-1)).toBeLessThan(410_000);
  });
});

describe("adjustAumSeriesForCompositionJumps", () => {
  it("compounds quiet days and holds level across a composition jump", () => {
    const adjusted = adjustAumSeriesForCompositionJumps([
      100_000, 102_000, 150_000, 153_000,
    ]);
    expect(adjusted[0]).toBe(100_000);
    expect(adjusted[1]).toBeCloseTo(102_000, 6);
    expect(adjusted[2]).toBeCloseTo(102_000, 6);
    expect(adjusted[3]).toBeCloseTo(104_040, 4);
  });
});

describe("isBridgeNetWorthCompositionJump", () => {
  it("treats a cash-dominated AIS clone as composition under 8%", () => {
    expect(
      isBridgeNetWorthCompositionJump(
        { totalAum: 400_000, cashAum: 50_000, investedAum: 350_000 },
        { totalAum: 416_000, cashAum: 66_000, investedAum: 350_000 },
      ),
    ).toBe(true);
  });

  it("keeps a quiet invested mark-to-market day", () => {
    expect(
      isBridgeNetWorthCompositionJump(
        { totalAum: 400_000, cashAum: 50_000, investedAum: 350_000 },
        { totalAum: 410_500, cashAum: 50_000, investedAum: 360_500 },
      ),
    ).toBe(false);
  });

  it("does not flatten a cash-to-invested transfer", () => {
    expect(
      isBridgeNetWorthCompositionJump(
        { totalAum: 400_000, cashAum: 60_000, investedAum: 340_000 },
        { totalAum: 400_200, cashAum: 50_000, investedAum: 350_200 },
      ),
    ).toBe(false);
  });
});

describe("repairBridgeAumTape", () => {
  it("drops an invented cash walk, an unmarked book, and a holdings dropout", () => {
    const repaired = repairBridgeAumTape([
      {
        date: "2026-05-20",
        totalAum: 318_000,
        cashAum: 59_000,
        cashHistory: true,
      },
      {
        date: "2026-05-21",
        totalAum: 345_000,
        cashAum: 86_000,
        cashHistory: true,
      },
      { date: "2026-06-30", totalAum: 237_000, totalCost: 327_000 },
      { date: "2026-07-03", totalAum: 205_000, totalCost: 345_000 },
      { date: "2026-07-06", totalAum: 276_000, totalCost: 306_000 },
      { date: "2026-08-13", totalAum: 323_000, totalCost: 270_000 },
      { date: "2026-08-14", totalAum: 298_000, totalCost: 246_000 },
      { date: "2026-08-15", totalAum: 258_000, totalCost: 205_000 },
      { date: "2026-08-16", totalAum: 293_000, totalCost: 241_000 },
      { date: "2026-08-17", totalAum: 310_000, totalCost: 264_000 },
      { date: "2026-08-18", totalAum: 293_000, totalCost: 242_000 },
      { date: "2026-08-19", totalAum: 328_000, totalCost: 264_000 },
      { date: "2026-08-24", totalAum: 322_000, totalCost: 255_000 },
      { date: "2026-08-25", totalAum: 303_000, totalCost: 236_000 },
      { date: "2026-08-26", totalAum: 325_000, totalCost: 258_000 },
      { date: "2026-08-28", totalAum: 320_000, totalCost: 254_000 },
      { date: "2026-08-29", totalAum: 333_000, totalCost: 268_000 },
      { date: "2026-08-31", totalAum: 335_000, totalCost: 269_000 },
      { date: "2026-09-01", totalAum: 323_000, totalCost: 262_000 },
      { date: "2026-10-07", totalAum: 317_000, totalCost: 257_000 },
    ]);
    const plotted = scopeBridgeAumTape(repaired, "unified");
    const level = new Map(plotted.map((point) => [point.date, point.totalAum]));
    expect(level.has("2026-05-21")).toBe(false);
    expect(level.has("2026-06-30")).toBe(false);
    expect(level.has("2026-07-03")).toBe(false);
    expect(level.get("2026-07-06")).toBe(276_000);
    expect(level.get("2026-08-15")).toBe(323_000);
    expect(level.get("2026-08-19")).toBe(328_000);
    expect(level.get("2026-08-25")).toBe(303_000);
    expect(level.get("2026-08-29")).toBe(333_000);
    expect(level.get("2026-09-01")).toBe(323_000);
    expect(level.get("2026-10-07")).toBe(317_000);
    const values = plotted.map((point) => point.totalAum);
    expect(Math.min(...values)).toBeGreaterThan(267_000);
  });

  it("keeps a drawdown that is still the book three weeks later", () => {
    const repaired = repairBridgeAumTape([
      { date: "2026-01-01", totalAum: 400_000, totalCost: 300_000 },
      { date: "2026-01-02", totalAum: 200_000, totalCost: 300_000 },
      { date: "2026-02-15", totalAum: 190_000, totalCost: 300_000 },
    ]);
    expect(repaired.map((point) => point.totalAum)).toEqual([
      400_000, 200_000, 190_000,
    ]);
  });

  it("keeps a market move that does not move cost", () => {
    const repaired = repairBridgeAumTape([
      { date: "2026-09-01", totalAum: 400_000, totalCost: 320_000 },
      { date: "2026-09-02", totalAum: 360_000, totalCost: 320_000 },
      { date: "2026-09-03", totalAum: 398_000, totalCost: 320_000 },
    ]);
    expect(repaired.map((point) => point.totalAum)).toEqual([
      400_000, 360_000, 398_000,
    ]);
  });

  it("keeps a rally that never clears an 8% hole", () => {
    const repaired = repairBridgeAumTape([
      { date: "2026-08-28", totalAum: 320_000, totalCost: 254_000 },
      { date: "2026-08-29", totalAum: 333_000, totalCost: 268_000 },
      { date: "2026-08-31", totalAum: 335_000, totalCost: 269_000 },
      { date: "2026-09-01", totalAum: 323_000, totalCost: 262_000 },
    ]);
    expect(repaired.map((point) => point.totalAum)).toEqual([
      320_000, 333_000, 335_000, 323_000,
    ]);
  });

  it("keeps a sale whose cost does not come back", () => {
    const repaired = repairBridgeAumTape([
      { date: "2026-08-01", totalAum: 400_000, totalCost: 320_000 },
      { date: "2026-08-02", totalAum: 300_000, totalCost: 220_000 },
      { date: "2026-08-20", totalAum: 310_000, totalCost: 220_000 },
    ]);
    expect(repaired.map((point) => point.totalAum)).toEqual([
      400_000, 300_000, 310_000,
    ]);
  });
});

describe("adjustAumTapeForCompositionJumps", () => {
  it("holds the tape flat across a cash clone and compounds the next market day", () => {
    const adjusted = adjustAumTapeForCompositionJumps([
      { totalAum: 400_000, cashAum: 50_000, investedAum: 350_000 },
      { totalAum: 416_000, cashAum: 66_000, investedAum: 350_000 },
      { totalAum: 420_160, cashAum: 66_000, investedAum: 354_160 },
    ]);
    expect(adjusted[0]).toBe(400_000);
    expect(adjusted[1]).toBe(400_000);
    expect(adjusted[2]).toBeCloseTo(404_000, 0);
  });
});

describe("familyWealthTrendFromTape", () => {
  it("does not treat a 4% cash AIS jump as a rally", () => {
    const result = familyWealthTrendFromTape([
      { totalAum: 400_000, cashAum: 50_000, investedAum: 350_000 },
      { totalAum: 401_000, cashAum: 50_500, investedAum: 350_500 },
      { totalAum: 416_000, cashAum: 66_000, investedAum: 350_000 },
    ]);
    expect(Math.abs(result.trendPct ?? 0)).toBeLessThan(1);
  });

  it("keeps raw levels on the tape while % uses the adjusted series", () => {
    const result = familyWealthTrendFromTape([
      { totalAum: 400_000, cashAum: 50_000, investedAum: 350_000 },
      { totalAum: 416_000, cashAum: 66_000, investedAum: 350_000 },
    ]);
    expect(result.levels.at(-1)).toBe(416_000);
    expect(result.values.at(-1)).toBe(400_000);
  });
});

describe("overlayLiveBridgeAumTape", () => {
  it("replaces today's snapshot with live market AUM", () => {
    const tape = overlayLiveBridgeAumTape(
      [
        { date: "2026-08-11", totalAum: 400_000 },
        { date: "2026-08-12", totalAum: 401_000 },
      ],
      { cashAum: 80_000, investedAum: 330_000 },
      "2026-08-12",
    );
    expect(tape.at(-1)?.totalAum).toBe(410_000);
    expect(tape).toHaveLength(2);
  });

  it("appends today when the live book is flat or negative", () => {
    const tape = overlayLiveBridgeAumTape(
      [{ date: "2026-09-28", totalAum: 1_000, cashAum: 1_000, investedAum: 0 }],
      { cashAum: -500, investedAum: 0 },
      "2026-09-29",
    );
    expect(tape.at(-1)).toEqual({
      date: "2026-09-29",
      totalAum: -500,
      cashAum: -500,
      investedAum: 0,
    });
    expect(scopeBridgeAumTape(tape, "household").at(-1)?.totalAum).toBe(-500);
  });

  it("appends today when the last snapshot is yesterday", () => {
    const tape = overlayLiveBridgeAumTape(
      [
        { date: "2026-08-10", totalAum: 400_000 },
        { date: "2026-08-11", totalAum: 401_000 },
      ],
      { cashAum: 80_000, investedAum: 330_000 },
      "2026-08-12",
    );
    expect(tape.at(-1)).toEqual({
      date: "2026-08-12",
      totalAum: 410_000,
      cashAum: 80_000,
      investedAum: 330_000,
    });
  });
});

describe("scopeBridgeAumTape", () => {
  const tape = [
    {
      date: "2026-08-10",
      totalAum: 100,
      cashAum: 40,
      investedAum: 60,
    },
    {
      date: "2026-08-11",
      totalAum: 130,
      cashAum: 50,
      investedAum: 80,
    },
    { date: "2026-08-09", totalAum: 90 },
  ];

  it("keeps the full book, including rows with no sleeve split", () => {
    expect(scopeBridgeAumTape(tape, "unified")).toEqual(tape);
  });

  it("draws household as the cash sleeve and drops a legacy total", () => {
    expect(scopeBridgeAumTape(tape, "household")).toEqual([
      { date: "2026-08-10", totalAum: 40, cashAum: 40, investedAum: 0 },
      { date: "2026-08-11", totalAum: 50, cashAum: 50, investedAum: 0 },
    ]);
  });

  it("draws portfolio as equities plus BTC", () => {
    expect(scopeBridgeAumTape(tape, "portfolio")).toEqual([
      { date: "2026-08-10", totalAum: 60, cashAum: 0, investedAum: 60 },
      { date: "2026-08-11", totalAum: 80, cashAum: 0, investedAum: 80 },
    ]);
  });

  it("keeps a flat or negative sleeve so the line can end on the gold total", () => {
    const signed = [
      {
        date: "2026-09-28",
        totalAum: 2_000,
        cashAum: 1_000,
        investedAum: 1_000,
      },
      {
        date: "2026-09-29",
        totalAum: 500,
        cashAum: -500,
        investedAum: 1_000,
      },
      {
        date: "2026-09-30",
        totalAum: 1_000,
        cashAum: 1_000,
        investedAum: 0,
      },
    ];
    expect(
      scopeBridgeAumTape(signed, "household").map((point) => point.totalAum),
    ).toEqual([1_000, -500, 1_000]);
    expect(
      scopeBridgeAumTape(signed, "portfolio").map((point) => point.totalAum),
    ).toEqual([1_000, 1_000, 0]);
  });

  it("maps focus to the book and keeps illiquid on the full book only", () => {
    expect(bridgeNetWorthScopeForFocus("household")).toBe("household");
    expect(bridgeNetWorthScopeForFocus("portfolio")).toBe("portfolio");
    expect(bridgeNetWorthScopeForFocus("unified")).toBe("unified");
    expect(
      bridgeScopedWealthTotal({
        scope: "household",
        totalWealth: 500,
        cashAum: 40,
        investedAum: 60,
      }),
    ).toBe(40);
    expect(
      bridgeScopedWealthTotal({
        scope: "portfolio",
        totalWealth: 500,
        cashAum: 40,
        investedAum: 60,
      }),
    ).toBe(60);
    expect(bridgeNetWorthIlliquidOffset("household", 80)).toBe(0);
    expect(bridgeNetWorthIlliquidOffset("portfolio", 80)).toBe(0);
    expect(bridgeNetWorthIlliquidOffset("unified", 80)).toBe(80);
    expect(
      bridgeScopedWealthTotal({
        scope: "unified",
        totalWealth: 500,
        cashAum: 40,
        investedAum: 60,
        loanObligation: -10,
      }),
    ).toBe(490);
    expect(
      bridgeScopedWealthTotal({
        scope: "household",
        totalWealth: 500,
        cashAum: 40,
        investedAum: 60,
        loanObligation: -10,
      }),
    ).toBe(30);
    expect(
      bridgeScopedWealthTotal({
        scope: "portfolio",
        totalWealth: 500,
        cashAum: 40,
        investedAum: 60,
        loanObligation: -10,
      }),
    ).toBe(60);
  });
});

describe("shiftBridgeNetWorthLevels", () => {
  it("lifts raw market levels by current included illiquid nets", () => {
    expect(shiftBridgeNetWorthLevels([400_000, 410_000], 80_000).at(-1)).toBe(
      490_000,
    );
  });

  it("drops plotted wealth by a payout-loan Restschuld", () => {
    const trend: BridgeNetWorthTrend = {
      trendValues: [100, 110],
      trendLevels: [100, 110],
      trendDates: ["2026-09-01", "2026-09-02"],
      trendPct: 10,
      trendDirection: "up",
    };
    expect(offsetBridgeNetWorthTrend(trend, -10).trendLevels).toEqual([
      90, 100,
    ]);
    expect(offsetBridgeNetWorthTrend(trend, 0)).toBe(trend);
  });
});

describe("formatBridgeNetWorthTrendLabel", () => {
  it("describes direction over 30 days (PDF narrative)", () => {
    expect(formatBridgeNetWorthTrendLabel(4.2, "up")).toContain("Growing");
    expect(formatBridgeNetWorthTrendLabel(-2.1, "down")).toContain("Down");
  });

  it("handles sparse snapshots", () => {
    expect(formatBridgeNetWorthTrendLabel(null, "flat")).toContain(
      "snapshots accumulate",
    );
  });
});

describe("bridge net worth trend live strip formatters", () => {
  it("marks short series as sparse", () => {
    expect(isBridgeNetWorthTrendSparse(2)).toBe(true);
    expect(
      isBridgeNetWorthTrendSparse(BRIDGE_NET_WORTH_TREND_FULL_SERIES_MIN),
    ).toBe(false);
  });

  it("uses honest period labels", () => {
    expect(formatBridgeNetWorthTrendPeriodLabel(5)).toBe("Since start");
    expect(
      formatBridgeNetWorthTrendPeriodLabel(
        BRIDGE_NET_WORTH_TREND_FULL_SERIES_MIN,
      ),
    ).toBe("30 days");
    expect(formatBridgeNetWorthTrendPeriodLabel(25, undefined, "ytd")).toBe(
      "This year",
    );
    expect(formatBridgeNetWorthTrendPeriodLabel(25, undefined, "1y")).toBe(
      "1 year",
    );
  });

  it("slices a trailing-year tape to 30d and YTD", () => {
    const trend = {
      trendValues: [100, 110, 120, 130],
      trendDates: ["2025-12-20", "2026-01-02", "2026-01-20", "2026-02-01"],
      trendPct: 30,
      trendDirection: "up" as const,
    };
    const ytd = sliceBridgeNetWorthTrend(trend, "ytd", "2026-02-01");
    expect(ytd.trendDates[0]).toBe("2026-01-02");
    expect(ytd.trendValues).toHaveLength(3);
    const month = sliceBridgeNetWorthTrend(trend, "30d", "2026-02-01");
    expect(month.trendDates[0]).toBe("2026-01-02");
    const year = sliceBridgeNetWorthTrend(trend, "1y", "2026-02-01");
    expect(year.trendValues).toHaveLength(4);
    const withLevels = sliceBridgeNetWorthTrend(
      {
        ...trend,
        trendLevels: [400_000, 410_000, 420_000, 430_000],
      },
      "ytd",
      "2026-02-01",
    );
    expect(withLevels.trendLevels).toEqual([410_000, 420_000, 430_000]);
  });

  it("names the first marked day when YTD starts long after 1 January", () => {
    const trend = {
      trendValues: [293_000, 317_000],
      trendDates: ["2026-07-01", "2026-10-07"],
      trendPct: 8.2,
      trendDirection: "up" as const,
    };
    expect(bridgeNetWorthRecordStartDate(trend, "ytd", "2026-10-07")).toBe(
      "2026-07-01",
    );
    expect(bridgeNetWorthRecordStartDate(trend, "1y", "2026-10-07")).toBe(
      "2026-07-01",
    );
    expect(bridgeNetWorthRecordStartDate(trend, "30d", "2026-10-07")).toBe(
      null,
    );
  });

  it("stays quiet when the record already covers the window", () => {
    const trend = {
      trendValues: [100, 110],
      trendDates: ["2026-01-01", "2026-10-07"],
      trendPct: 10,
      trendDirection: "up" as const,
    };
    expect(bridgeNetWorthRecordStartDate(trend, "ytd", "2026-10-07")).toBe(
      null,
    );
    const near = {
      trendValues: [100, 110],
      trendDates: ["2026-01-04", "2026-10-07"],
      trendPct: 10,
      trendDirection: "up" as const,
    };
    expect(bridgeNetWorthRecordStartDate(near, "ytd", "2026-10-07")).toBe(null);
  });

  it("window chip % follows plotted levels, not the flow-adjusted tape", () => {
    const sliced = sliceBridgeNetWorthTrend(
      {
        trendValues: [100_000, 100_500, 100_200],
        trendLevels: [312_000, 306_000, 295_000],
        trendDates: ["2026-08-17", "2026-09-01", "2026-09-16"],
        trendPct: 0.2,
        trendDirection: "up",
      },
      "30d",
      "2026-09-16",
    );
    expect(sliced.trendPct).toBeCloseTo(
      ((295_000 - 312_000) / 312_000) * 100,
      5,
    );
    expect(sliced.trendDirection).toBe("down");
  });

  it("ignores misaligned trendLevels when slicing", () => {
    const sliced = sliceBridgeNetWorthTrend(
      {
        trendValues: [100, 110, 120],
        trendLevels: [400_000],
        trendDates: ["2026-01-01", "2026-01-15", "2026-02-01"],
        trendPct: 20,
        trendDirection: "up",
      },
      "ytd",
      "2026-02-01",
    );
    expect(sliced.trendValues).toEqual([100, 110, 120]);
    expect(sliced.trendLevels).toEqual([100, 110, 120]);
  });

  it("hides window chips that plot the same dates as a shorter range", () => {
    const twoDays: BridgeNetWorthTrend = {
      trendValues: [3620, 3598],
      trendDates: ["2026-09-15", "2026-09-16"],
      trendPct: -0.6,
      trendDirection: "down",
    };
    expect(listBridgeNetWorthWindows(twoDays, "2026-09-16")).toEqual(["30d"]);
    expect(resolveBridgeNetWorthWindow(twoDays, "1y", "2026-09-16")).toBe(
      "30d",
    );
    expect(resolveBridgeNetWorthWindow(twoDays, "ytd", "2026-09-16")).toBe(
      "30d",
    );

    const yearTape: BridgeNetWorthTrend = {
      trendValues: [100, 110, 120, 130],
      trendDates: ["2025-12-20", "2026-01-02", "2026-01-20", "2026-02-01"],
      trendPct: 30,
      trendDirection: "up",
    };
    // 30d and YTD both start 2026-01-02 — keep 30d, offer 1y for December.
    expect(listBridgeNetWorthWindows(yearTape, "2026-02-01")).toEqual([
      "30d",
      "1y",
    ]);

    const ytdDistinct: BridgeNetWorthTrend = {
      trendValues: [100, 110, 120, 130],
      trendDates: ["2026-03-01", "2026-06-01", "2026-08-20", "2026-09-16"],
      trendPct: 30,
      trendDirection: "up",
    };
    expect(listBridgeNetWorthWindows(ytdDistinct, "2026-09-16")).toEqual([
      "30d",
      "ytd",
    ]);
  });

  it("splits mono pct and direction word", () => {
    expect(formatBridgeNetWorthTrendPct(4.2)).toMatch(/\+?4/);
    expect(formatBridgeNetWorthTrendPct(null)).toBe("Building history");
    expect(formatBridgeNetWorthTrendDirectionWord("up")).toBe("Growing");
    expect(formatBridgeNetWorthTrendDirectionWord("down")).toBe("Down");
    expect(formatBridgeNetWorthTrendDirectionWord("flat")).toBe("Steady");
  });

  it("labels a short 30-day tape as since start", () => {
    expect(formatBridgeNetWorthTrendRangeChip("30d", 2)).toBe("Since start");
    expect(formatBridgeNetWorthTrendRangeChip("30d", 19)).toBe("Since start");
    expect(formatBridgeNetWorthTrendRangeChip("30d", 20)).toBe("30D");
    expect(formatBridgeNetWorthTrendRangeChip("ytd", 2)).toBe("YTD");
    expect(formatBridgeNetWorthTrendRangeChip("1y", 2)).toBe("1Y");
    expect(
      formatBridgeNetWorthTrendRangeChip(
        "ytd",
        40,
        EN_FAMILY_WEALTH_COPY_EXPORT,
        "Since 01.07.2026",
      ),
    ).toBe("Since 01.07.2026");
    expect(
      formatBridgeNetWorthTrendRangeChip(
        "ytd",
        2,
        EN_FAMILY_WEALTH_COPY_EXPORT,
        "  ",
      ),
    ).toBe("YTD");
  });

  it("builds a calm aria sentence", () => {
    const aria = formatBridgeNetWorthTrendAria({
      pointCount: 25,
      trendPct: 3.1,
      direction: "up",
    });
    expect(aria).toMatch(/30 days/i);
    expect(aria).toMatch(/Growing/i);
    expect(aria).toMatch(/sparkline/i);
  });
});

describe("bridge net worth series helpers", () => {
  it("means visible points", () => {
    expect(meanBridgeNetWorthValues([100, 200, 300])).toBe(200);
    expect(meanBridgeNetWorthValues([])).toBeNull();
  });

  it("delta vs previous point", () => {
    expect(bridgeNetWorthPointDelta([100, 110, 105], 2)).toBe(-5);
    expect(bridgeNetWorthPointDelta([100, 110], 0)).toBeNull();
  });

  it("builds a padded series with a mean y and area", () => {
    const points = buildBridgeNetWorthSeriesPoints([100, 110, 120]);
    expect(points).toHaveLength(3);
    expect(points?.[0]?.x).toBe(0);
    expect(points?.at(-1)?.x).toBe(BRIDGE_NET_WORTH_SERIES_VIEW_W);
    const area = buildBridgeNetWorthSeriesAreaPath(points ?? []);
    expect(area).toMatch(/^M /);
    expect(area).toMatch(/ C /);
    const meanY = bridgeNetWorthMeanY([100, 110, 120]);
    expect(meanY).toBeGreaterThan(0);
    expect(meanY).toBeLessThan(BRIDGE_NET_WORTH_SERIES_VIEW_H);
  });

  it("hides series geometry below two points", () => {
    expect(buildBridgeNetWorthSeriesPoints([100])).toBeNull();
    expect(buildBridgeNetWorthSeriesSmoothLinePath([])).toBeNull();
  });

  it("centers a constant series in the plot", () => {
    const points = buildBridgeNetWorthSeriesPoints([25_000, 25_000]);
    const mid =
      BRIDGE_NET_WORTH_SERIES_PAD.top +
      (BRIDGE_NET_WORTH_SERIES_VIEW_H -
        BRIDGE_NET_WORTH_SERIES_PAD.top -
        BRIDGE_NET_WORTH_SERIES_PAD.bottom) /
        2;
    expect(points?.[0]?.y).toBeCloseTo(mid);
    expect(points?.[1]?.y).toBeCloseTo(mid);
    expect(bridgeNetWorthMeanY([25_000, 25_000])).toBeCloseTo(mid);
  });

  it("rounds the series through cubic segments", () => {
    const points = buildBridgeNetWorthSeriesPoints([100, 108, 102, 120]);
    const path = buildBridgeNetWorthSeriesSmoothLinePath(points ?? []);
    expect(path).toMatch(/^M /);
    expect(path).toMatch(/ C /);
    expect(path).not.toMatch(/ L /);
  });

  it("ends the stroke on the latest value, inset from the edge", () => {
    const points = buildBridgeNetWorthSeriesPoints([100, 110, 140, 200]);
    expect(points).not.toBeNull();
    if (!points) return;
    const last = points.at(-1);
    expect(last).toBeDefined();
    if (!last) return;
    const full = buildBridgeNetWorthSeriesSmoothLinePath(points);
    const stroke = buildBridgeNetWorthSeriesStrokeEnd(points, 4);
    const area = buildBridgeNetWorthSeriesAreaPath(
      points,
      BRIDGE_NET_WORTH_SERIES_VIEW_H,
      undefined,
      4,
    );
    expect(stroke).not.toBeNull();
    if (!stroke || !full || !area) return;
    expect(stroke.x).toBeCloseTo(last.x - 4, 2);
    expect(stroke.y).toBe(last.y);
    expect(
      stroke.d.endsWith(`${stroke.x.toFixed(2)},${last.y.toFixed(2)}`),
    ).toBe(true);
    expect(full.endsWith(`${last.x.toFixed(2)},${last.y.toFixed(2)}`)).toBe(
      true,
    );
    expect(area).toContain(`${last.x.toFixed(2)},${last.y.toFixed(2)}`);
    expect(buildBridgeNetWorthSeriesStrokeEnd(points, 0)?.d).toBe(full);
  });

  it("picks the nearest series index by view x", () => {
    const points = buildBridgeNetWorthSeriesPoints([100, 110, 120]);
    expect(points).not.toBeNull();
    if (!points) return;
    expect(nearestBridgeNetWorthSeriesIndex(points, points[0]?.x ?? 0)).toBe(0);
    expect(nearestBridgeNetWorthSeriesIndex(points, points[2]?.x ?? 0)).toBe(2);
  });

  it("formats hover as date · value · signed delta", () => {
    const hover = formatBridgeNetWorthTrendHover({
      date: "2026-08-12",
      value: 401_000,
      delta: 1_200,
      currency: "EUR",
      formatLocale: "de-DE",
    });
    expect(hover.dateLabel).toMatch(/12\.08\.?/);
    expect(hover.dateLabel).not.toMatch(/2026/);
    expect(hover.valueLabel).toMatch(/401/);
    expect(hover.deltaLabel).toMatch(/\+/);
  });

  it("keeps tape dates aligned with adjusted values", () => {
    const result = familyWealthTrendFromTape([
      {
        date: "2026-08-01",
        totalAum: 400_000,
        cashAum: 50_000,
        investedAum: 350_000,
      },
      {
        date: "2026-08-02",
        totalAum: 401_000,
        cashAum: 50_500,
        investedAum: 350_500,
      },
    ]);
    expect(result.dates).toEqual(["2026-08-01", "2026-08-02"]);
    expect(result.dates).toHaveLength(result.values.length);
  });
});

describe("buildFamilyWealthEncouragementLine", () => {
  it("welcomes empty state users", () => {
    expect(
      buildFamilyWealthEncouragementLine({
        hasPortfolio: false,
        hasHousehold: false,
        dayChangePct: 0,
        envelopeAvailable: null,
        envelopeOverspendCount: 0,
        trendDirection: "flat",
      }),
    ).toMatch(/budget/i);
  });

  it("uses household-only empty copy without investment language", () => {
    const line = buildFamilyWealthEncouragementLine(
      {
        hasPortfolio: false,
        hasHousehold: false,
        dayChangePct: 0,
        envelopeAvailable: null,
        envelopeOverspendCount: 0,
        trendDirection: "flat",
      },
      EN_FAMILY_WEALTH_COPY_EXPORT,
      "household",
    );
    expect(line).toMatch(/expense/i);
    expect(line).not.toMatch(/invest/i);
  });

  it("does not pitch investments on household focus when only household exists", () => {
    const line = buildFamilyWealthEncouragementLine(
      {
        hasPortfolio: false,
        hasHousehold: true,
        dayChangePct: 0,
        envelopeAvailable: null,
        envelopeOverspendCount: 0,
        trendDirection: "flat",
      },
      EN_FAMILY_WEALTH_COPY_EXPORT,
      "household",
    );
    expect(line).not.toMatch(/invest/i);
  });

  it("celebrates on-track months", () => {
    expect(
      buildFamilyWealthEncouragementLine({
        hasPortfolio: true,
        hasHousehold: true,
        dayChangePct: 0.8,
        envelopeAvailable: 1200,
        envelopeOverspendCount: 0,
        trendDirection: "up",
      }),
    ).toContain("on track");
  });

  it("warns gently on overspend envelopes", () => {
    expect(
      buildFamilyWealthEncouragementLine({
        hasPortfolio: true,
        hasHousehold: true,
        dayChangePct: 0,
        envelopeAvailable: 200,
        envelopeOverspendCount: 2,
        trendDirection: "flat",
      }),
    ).toContain("envelopes");
  });
});

describe("L-06: chart end = hero (one book)", () => {
  // Showcase-like book: statement funds 7.400 €, Bitcoin XBT 420 €,
  // a receivable, a home (illiquid) and a standalone loan.
  const treasury = {
    cashValue: 20_000,
    btcValue: 10_000,
    xbtValue: 420,
    equitiesValue: 36_000,
  };
  const marketAum = 66_420;
  const statementNet = 7_400;
  const receivableNet = 1_500;
  const illiquidNet = 250_000;
  const loanObligation = -20_000;
  const totalWealth = marketAum + illiquidNet + receivableNet + statementNet;
  const today = "2026-11-20";
  // Stored nights already carry statement marks and Bitcoin XBT.
  const series = [
    {
      date: "2026-11-02",
      totalAum: 75_000,
      cashAum: 20_000,
      investedAum: 55_000,
    },
    {
      date: "2026-11-05",
      totalAum: 75_600,
      cashAum: 20_000,
      investedAum: 55_600,
    },
  ];

  function plotted(scope: "unified" | "household" | "portfolio") {
    const live = bridgeLiveAumSplitFromBook({
      totalWealth,
      illiquidNet,
      treasury,
    });
    const tape = overlayLiveBridgeAumTape(series, live, today);
    const scoped = scopeBridgeAumTape(repairBridgeAumTape(tape), scope);
    const built = familyWealthTrendFromTape(scoped);
    const trend: BridgeNetWorthTrend = {
      trendValues: built.values,
      trendLevels: shiftBridgeNetWorthLevels(
        built.levels,
        bridgeNetWorthIlliquidOffset(scope, illiquidNet),
      ),
      trendDates: built.dates,
      trendPct: built.trendPct,
      trendDirection: built.trendDirection,
    };
    // page.tsx: loans on Alles and Haushalt, not on Vermögen.
    return offsetBridgeNetWorthTrend(
      trend,
      scope === "portfolio" ? 0 : loanObligation,
    );
  }

  function hero(scope: "unified" | "household" | "portfolio") {
    return bridgeScopedWealthTotal({
      scope,
      totalWealth,
      cashAum: treasury.cashValue,
      investedAum: bridgeInvestedAum(treasury),
      loanObligation,
    });
  }

  it("live split carries Bitcoin XBT, statement funds and receivables", () => {
    expect(
      bridgeLiveAumSplitFromBook({ totalWealth, illiquidNet, treasury }),
    ).toEqual({
      cashAum: 20_000,
      investedAum: 46_420,
      statementAum: 0,
      bookAum: marketAum + statementNet + receivableNet,
    });
  });

  it("last plotted point equals the hero on Alles, Haushalt and Vermögen", () => {
    for (const scope of ["unified", "household", "portfolio"] as const) {
      const levels = bridgeNetWorthPlotValues(plotted(scope));
      expect(levels.at(-1), scope).toBeCloseTo(hero(scope), 6);
    }
    expect(hero("unified")).toBe(305_320);
  });

  it("does not lift stored nights by the statement book (no double count)", () => {
    const trend = plotted("unified");
    expect(trend.trendDates).toEqual(["2026-11-02", "2026-11-05", today]);
    expect(bridgeNetWorthPlotValues(trend).slice(0, 2)).toEqual([
      75_000 + illiquidNet + loanObligation,
      75_600 + illiquidNet + loanObligation,
    ]);
  });

  it("'im Zeitraum' % is measured to the corrected end (the hero)", () => {
    const summary = summarizeUebersichtRange(plotted("unified"), "30d", today);
    const start = 75_000 + illiquidNet + loanObligation;
    expect(summary?.startValue).toBe(start);
    expect(summary?.endValue).toBeCloseTo(hero("unified"), 6);
    expect(summary?.pct).toBeCloseTo(
      ((hero("unified") - start) / start) * 100,
      6,
    );
  });

  it("without bookAum the overlay keeps cash + invested (legacy callers)", () => {
    const tape = overlayLiveBridgeAumTape(
      series,
      { cashAum: 20_000, investedAum: 46_420 },
      today,
    );
    expect(tape.at(-1)?.totalAum).toBe(66_420);
  });
});

describe("Anlagen with report funds and Strategien (2026-12-21)", () => {
  // Quoted book: cash 20.000, Bitcoin BTC 10.000, listed 36.000.
  // Report funds 7.400 and Strategien 2.000 sit beside it.
  const treasury = {
    cashValue: 20_000,
    btcValue: 10_000,
    xbtValue: 0,
    equitiesValue: 36_000,
    statementFundValue: 7_400,
    statementSleeveValue: 2_000,
  };
  const totalWealth = 66_000 + 7_400 + 2_000;
  const today = "2026-12-21";
  // Stored nights: invested = market − cash (funds in), Strategien apart.
  const series = [
    {
      date: "2026-12-18",
      totalAum: 75_000,
      cashAum: 20_000,
      investedAum: 53_000,
      statementAum: 2_000,
    },
    {
      date: "2026-12-19",
      totalAum: 75_400,
      cashAum: 20_000,
      investedAum: 53_400,
      statementAum: 2_000,
    },
  ];

  function scoped(scope: "unified" | "household" | "portfolio") {
    const live = bridgeLiveAumSplitFromBook({
      totalWealth,
      illiquidNet: 0,
      treasury,
    });
    const tape = overlayLiveBridgeAumTape(series, live, today);
    return scopeBridgeAumTape(repairBridgeAumTape(tape), scope);
  }

  function hero(scope: "unified" | "household" | "portfolio") {
    return bridgeScopedWealthTotal({
      scope,
      totalWealth,
      cashAum: treasury.cashValue,
      investedAum: bridgeInvestedAum(treasury),
    });
  }

  it("Anlagen hero counts report funds and Strategien", () => {
    expect(hero("portfolio")).toBe(55_400);
  });

  it("today's split uses the stored nights' definitions", () => {
    expect(
      bridgeLiveAumSplitFromBook({ totalWealth, illiquidNet: 0, treasury }),
    ).toEqual({
      cashAum: 20_000,
      investedAum: 53_400,
      statementAum: 2_000,
      bookAum: 75_400,
    });
  });

  it("Anlagen line does not drop on today and ends on the hero", () => {
    expect(scoped("portfolio").map((point) => point.totalAum)).toEqual([
      55_000, 55_400, 55_400,
    ]);
    expect(scoped("portfolio").at(-1)?.totalAum).toBe(hero("portfolio"));
  });

  it("leaves Alles and Haushalt where they were", () => {
    expect(hero("unified")).toBe(75_400);
    expect(scoped("unified").map((point) => point.totalAum)).toEqual([
      75_000, 75_400, 75_400,
    ]);
    expect(hero("household")).toBe(20_000);
    expect(scoped("household").at(-1)?.totalAum).toBe(20_000);
  });
});

describe("Heute % against the hero total", () => {
  const NBSP = "\u00a0";

  it("−266 € on 323.781 € reads ▼0,1 %", () => {
    const pct = bridgeHeroDayChangePct({ dayChange: -266 }, 323_781);
    expect(pct).not.toBeNull();
    expect(formatUebersichtDeltaPct(pct, "de-DE")).toBe(
      `\u2212\u20600,1${NBSP}%`,
    );
    expect(uebersichtDeltaTone(pct, -266)).toBe("loss");
    // The old quoted-book denominator (~66.500 €) printed −0,4 %.
    expect(
      formatUebersichtDeltaPct(
        bridgeHeroDayChangePct({ dayChange: -266 }, 66_500),
        "de-DE",
      ),
    ).toBe(`\u2212\u20600,4${NBSP}%`);
  });

  it("keeps the quoted-book % when the gold book is not positive", () => {
    expect(
      bridgeHeroDayChangePct({ dayChange: -266, dayChangePct: -0.4 }, -5_000),
    ).toBe(-0.4);
    expect(
      bridgeHeroDayChangePct({ dayChange: -266, dayChangePct: -0.4 }, 0),
    ).toBe(-0.4);
    expect(
      bridgeHeroDayChangePct({ dayChange: 300, dayChangePct: 0.5 }, 200),
    ).toBe(0.5);
  });

  it("omits Heute % when there is no quoted day", () => {
    expect(bridgeHeroDayChangePct({ dayChange: null }, 323_781)).toBeNull();
    expect(
      bridgeHeroDayChangePct({ dayChange: Number.NaN }, 323_781),
    ).toBeNull();
  });
});

describe("reconcileStatementMarksOnTape", () => {
  it("replaces recorded statementAum with carry-forward marks on each snapshot day", () => {
    const tape = [
      {
        date: "2026-10-15",
        totalAum: 100_000,
        cashAum: 20_000,
        investedAum: 80_000,
        statementAum: 0,
      },
      {
        date: "2026-11-15",
        totalAum: 102_000,
        cashAum: 20_000,
        investedAum: 81_000,
        statementAum: 1_000,
      },
      {
        date: "2026-12-05",
        totalAum: 103_000,
        cashAum: 20_000,
        investedAum: 82_000,
        statementAum: 1_000,
      },
    ];
    // Captain later receives the 01.12 statement showing 1.250 € (was 1.000 € on 01.11)
    const reconciled = reconcileStatementMarksOnTape(tape, [
      {
        createdAtDate: "2026-11-01",
        marks: [
          { asOf: "2026-12-01", valueBase: 1_250 },
          { asOf: "2026-11-01", valueBase: 1_000 },
        ],
      },
    ]);
    expect(reconciled.map((p) => p.totalAum)).toEqual([
      100_000, // before first report (01.11) → 0 €
      102_000, // 01.11 mark matches recorded 1.000 € → no double count
      103_250, // 05.12 swaps recorded 1.000 € for 01.12 mark 1.250 €
    ]);
    expect(reconciled.map((p) => p.statementAum)).toEqual([0, 1_000, 1_250]);
    // Cash and quoted invested sleeves stay untouched
    expect(reconciled.map((p) => p.investedAum)).toEqual([
      80_000, 81_000, 82_000,
    ]);
  });

  it("backfills legacy snapshots strictly before sleeve.createdAtDate without double-counting later ones", () => {
    const legacyTape = [
      {
        date: "2026-10-15",
        totalAum: 50_000,
        cashAum: 10_000,
        investedAum: 40_000,
      },
      {
        date: "2026-11-15",
        totalAum: 51_000,
        cashAum: 10_000,
        investedAum: 41_000,
      },
      {
        date: "2026-12-15",
        totalAum: 53_000,
        cashAum: 10_000,
        investedAum: 42_000,
      },
    ];
    // Sleeve created on 2026-12-15; captain backfills 01.11 (900 €) and 01.12 (1.000 €)
    const reconciled = reconcileStatementMarksOnTape(legacyTape, [
      {
        createdAtDate: "2026-12-15",
        marks: [
          { asOf: "2026-11-01", valueBase: 900 },
          { asOf: "2026-12-01", valueBase: 1_000 },
        ],
      },
    ]);
    expect(reconciled.map((p) => p.totalAum)).toEqual([
      50_000, // before 01.11 mark → 0 € added
      51_900, // 15.11 < createdAtDate (15.12) → 01.11 mark 900 € added
      53_000, // 15.12 >= createdAtDate & legacy statementAum unknown → left untouched (no double count)
    ]);
  });

  it("strips recorded statementAum when the last Fonds is deleted", () => {
    const tape = [
      {
        date: "2026-12-10",
        totalAum: 51_000,
        cashAum: 10_000,
        investedAum: 40_000,
        statementAum: 1_000,
      },
    ];
    const reconciled = reconcileStatementMarksOnTape(tape, []);
    expect(reconciled[0]?.totalAum).toBe(50_000);
    expect(reconciled[0]?.statementAum).toBe(0);
  });

  it("leaves cashHistory points untouched", () => {
    const tape = [
      {
        date: "2026-10-05",
        totalAum: 10_000,
        cashAum: 10_000,
        investedAum: null,
        cashHistory: true,
      },
    ];
    const reconciled = reconcileStatementMarksOnTape(tape, [
      {
        createdAtDate: "2026-12-15",
        marks: [{ asOf: "2026-10-01", valueBase: 1_000 }],
      },
    ]);
    expect(reconciled[0]?.totalAum).toBe(10_000);
  });
});
