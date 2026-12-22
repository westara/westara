import { describe, expect, it } from "vitest";

import {
  buildPositionChartOverlay,
  chartDateForEventId,
  computeSimpleMovingAverage,
  currentHoldingOpen,
  firstChartEventDate,
  isPositionChartTradeType,
  overlayEventIdsOnDate,
  POSITION_CHART_MARK_MAX,
  POSITION_CHART_RANGE_90D,
  POSITION_CHART_RANGE_HOLDING,
  priceChartYDomain,
  shouldExtendPositionHistory,
  shouldShowPriceChartAvgCost,
  slicePriceHistoryForRange,
  snapEventDateToChart,
  tapeStartsAfterFirstEvent,
  walkingAvgCostMatchesCurrent,
} from "@/lib/captain/fleet/fleet-position-chart-overlay-shared";

const HISTORY = [
  { date: "2026-05-22", close: 14.2 },
  { date: "2026-05-25", close: 14.8 },
  { date: "2026-05-26", close: 15.1 },
  { date: "2026-06-23", close: 15.4 },
  { date: "2026-07-21", close: 14.6 },
  { date: "2026-08-18", close: 16.1 },
] as const;

describe("isPositionChartTradeType", () => {
  it("keeps quantity-changing market actions only", () => {
    expect(isPositionChartTradeType("buy")).toBe(true);
    expect(isPositionChartTradeType("sell")).toBe(true);
    expect(isPositionChartTradeType("transfer_in")).toBe(true);
    expect(isPositionChartTradeType("transfer_out")).toBe(true);
    expect(isPositionChartTradeType("stock_split")).toBe(false);
    expect(isPositionChartTradeType("dividend")).toBe(false);
    expect(isPositionChartTradeType("fee")).toBe(false);
    expect(isPositionChartTradeType("opening_balance")).toBe(false);
  });
});

describe("snapEventDateToChart", () => {
  const dates = HISTORY.map((point) => point.date);

  it("keeps an exact trading day", () => {
    expect(snapEventDateToChart("2026-05-26", dates)).toBe("2026-05-26");
  });

  it("snaps a weekend buy to the next session", () => {
    expect(snapEventDateToChart("2026-05-23", dates)).toBe("2026-05-25");
  });

  it("snaps a Saturday after the last bar onto the last bar", () => {
    expect(snapEventDateToChart("2026-08-19", dates)).toBe("2026-08-18");
  });

  it("drops events before the window", () => {
    expect(snapEventDateToChart("2026-04-01", dates)).toBeNull();
  });

  it("drops events far after the window", () => {
    expect(snapEventDateToChart("2026-09-01", dates)).toBeNull();
  });
});

describe("priceChartYDomain", () => {
  it("does not pin the floor at 0", () => {
    const domain = priceChartYDomain([13.8, 16.4, 15.1]);
    expect(domain).not.toBeNull();
    expect(domain?.[0]).toBeGreaterThan(10);
    expect(domain?.[0]).toBeLessThan(13.8);
    expect(domain?.[1]).toBeGreaterThan(16.4);
  });

  it("includes an Einstand extra in the domain", () => {
    const near = priceChartYDomain([14, 16], [13.7]);
    expect(near?.[0]).toBeLessThanOrEqual(13.7);
  });
});

describe("buildPositionChartOverlay", () => {
  it("collapses same-day buy and sell onto one mixed mark", () => {
    const overlay = buildPositionChartOverlay({
      priceHistory: HISTORY,
      transactions: [
        {
          id: "b1",
          transactionDate: "2026-06-23",
          transactionType: "buy",
          quantity: "10",
          price: "15.20",
        },
        {
          id: "s1",
          transactionDate: "2026-06-23",
          transactionType: "sell",
          quantity: "4",
          price: "15.40",
        },
      ],
    });

    expect(overlay.showMarks).toBe(true);
    expect(overlay.markEventCount).toBe(2);
    const point = overlay.points.find((row) => row.date === "2026-06-23");
    expect(point?.markKind).toBe("mixed");
    expect(point?.markEvents?.map((event) => event.id)).toEqual(["b1", "s1"]);
    expect(overlayEventIdsOnDate(point)).toEqual(["b1", "s1"]);
    expect(chartDateForEventId(overlay, "b1")).toBe("2026-06-23");
  });

  it("ignores dividends and opening balances", () => {
    const overlay = buildPositionChartOverlay({
      priceHistory: HISTORY,
      transactions: [
        {
          id: "d1",
          transactionDate: "2026-06-23",
          transactionType: "dividend",
          quantity: "0",
          price: null,
        },
        {
          id: "o1",
          transactionDate: "2026-05-22",
          transactionType: "opening_balance",
          quantity: "20",
          price: "12",
        },
      ],
    });
    expect(overlay.showMarks).toBe(false);
    expect(overlay.markEventCount).toBe(0);
    expect(overlay.points.every((point) => !point.markKind)).toBe(true);
  });

  it("hides trade beads when the window is denser than the cap", () => {
    const transactions = Array.from(
      { length: POSITION_CHART_MARK_MAX + 1 },
      (_, index) => ({
        id: `b${index}`,
        transactionDate: HISTORY[index % HISTORY.length]?.date ?? "2026-05-26",
        transactionType: "buy",
        quantity: "1",
        price: "15",
      }),
    );
    const overlay = buildPositionChartOverlay({
      priceHistory: HISTORY,
      transactions,
    });
    expect(overlay.showMarks).toBe(false);
    expect(overlay.markEventCount).toBe(POSITION_CHART_MARK_MAX + 1);
    expect(overlay.points.every((point) => point.markKind == null)).toBe(true);
  });

  it("keeps a split hairline even when trade beads are hidden", () => {
    const trades = Array.from(
      { length: POSITION_CHART_MARK_MAX + 1 },
      (_, index) => ({
        id: `b${index}`,
        transactionDate: HISTORY[index % HISTORY.length]?.date ?? "2026-05-26",
        transactionType: "buy",
        quantity: "1",
        price: "15",
      }),
    );
    const overlay = buildPositionChartOverlay({
      priceHistory: HISTORY,
      transactions: [
        ...trades,
        {
          id: "sp1",
          transactionDate: "2026-07-21",
          transactionType: "stock_split",
          quantity: "2",
          price: null,
        },
      ],
    });
    expect(overlay.showMarks).toBe(false);
    expect(overlay.splitDates).toEqual(["2026-07-21"]);
    const splitPoint = overlay.points.find((row) => row.date === "2026-07-21");
    expect(splitPoint?.splitEvents?.[0]?.id).toBe("sp1");
  });

  it("draws Einstand on the path, or nearby if the series still has room", () => {
    const near = buildPositionChartOverlay({
      priceHistory: HISTORY,
      transactions: [],
      avgCost: 14.9,
    });
    expect(near.avgCostLine).toBe(14.9);
    expect(near.yDomain?.[0]).toBeLessThan(14.2);

    const nearbyBelow = buildPositionChartOverlay({
      priceHistory: HISTORY,
      transactions: [],
      avgCost: 12.4,
    });
    expect(nearbyBelow.avgCostLine).toBe(12.4);

    const far = buildPositionChartOverlay({
      priceHistory: HISTORY,
      transactions: [],
      avgCost: 4,
    });
    expect(far.avgCostLine).toBeNull();
    expect(far.yDomain?.[0]).toBeGreaterThan(10);
  });

  it("treats transfer in/out as buy/sell beads", () => {
    const overlay = buildPositionChartOverlay({
      priceHistory: HISTORY,
      transactions: [
        {
          id: "ti",
          transactionDate: "2026-05-22",
          transactionType: "transfer_in",
          quantity: "5",
          price: "14.10",
        },
        {
          id: "to",
          transactionDate: "2026-08-18",
          transactionType: "transfer_out",
          quantity: "2",
          price: "16.00",
        },
      ],
    });
    expect(
      overlay.points.find((row) => row.date === "2026-05-22")?.markKind,
    ).toBe("buy");
    expect(
      overlay.points.find((row) => row.date === "2026-08-18")?.markKind,
    ).toBe("sell");
  });

  it("steps Einstand after each buy when the walk matches today", () => {
    const overlay = buildPositionChartOverlay({
      priceHistory: HISTORY,
      transactions: [
        {
          id: "b1",
          transactionDate: "2026-05-22",
          transactionType: "buy",
          quantity: "10",
          price: "14.20",
        },
        {
          id: "b2",
          transactionDate: "2026-07-21",
          transactionType: "buy",
          quantity: "10",
          price: "15.60",
        },
      ],
      avgCost: 14.9,
    });
    expect(overlay.hasWalkingAvgCost).toBe(true);
    expect(overlay.avgCostLine).toBeCloseTo(14.9);
    expect(
      overlay.points.find((row) => row.date === "2026-05-26")?.avgCost,
    ).toBeCloseTo(14.2);
    expect(
      overlay.points.find((row) => row.date === "2026-08-18")?.avgCost,
    ).toBeCloseTo(14.9);
  });

  it("keeps a flat Einstand when replay does not match today's Ø Kosten", () => {
    const overlay = buildPositionChartOverlay({
      priceHistory: HISTORY,
      transactions: [
        {
          id: "b1",
          transactionDate: "2026-05-22",
          transactionType: "buy",
          quantity: "10",
          price: "14.20",
        },
      ],
      avgCost: 40,
    });
    expect(overlay.hasWalkingAvgCost).toBe(false);
    expect(overlay.points.every((point) => point.avgCost == null)).toBe(true);
    expect(overlay.avgCostLine).toBeNull();
  });

  it("seeds Einstand from a buy before the visible window", () => {
    const overlay = buildPositionChartOverlay({
      priceHistory: HISTORY,
      transactions: [
        {
          id: "b0",
          transactionDate: "2026-04-01",
          transactionType: "buy",
          quantity: "10",
          price: "14.50",
        },
        {
          id: "b1",
          transactionDate: "2026-07-21",
          transactionType: "buy",
          quantity: "10",
          price: "15.50",
        },
      ],
      avgCost: 15,
    });
    expect(overlay.hasWalkingAvgCost).toBe(true);
    expect(overlay.points[0]?.avgCost).toBeCloseTo(14.5);
    expect(
      overlay.points.find((row) => row.date === "2026-08-18")?.avgCost,
    ).toBeCloseTo(15);
  });
});

describe("walkingAvgCostMatchesCurrent", () => {
  it("allows a small rounding gap and rejects a rebuilt miss", () => {
    expect(walkingAvgCostMatchesCurrent(14.9, 14.91)).toBe(true);
    expect(walkingAvgCostMatchesCurrent(14.2, 40)).toBe(false);
    expect(walkingAvgCostMatchesCurrent(null, 14.9)).toBe(false);
  });
});

describe("firstChartEventDate", () => {
  it("uses the earliest buy, split, or opening — not a dividend", () => {
    expect(
      firstChartEventDate([
        {
          transactionDate: "2026-06-01",
          transactionType: "dividend",
        },
        {
          transactionDate: "2026-03-02",
          transactionType: "opening_balance",
        },
        {
          transactionDate: "2026-04-10",
          transactionType: "buy",
        },
      ]),
    ).toBe("2026-03-02");
  });
});

describe("currentHoldingOpen", () => {
  it("starts after the last flatten, not the first-ever Kauf", () => {
    expect(
      currentHoldingOpen([
        {
          id: "b1",
          transactionDate: "2024-01-02",
          transactionType: "buy",
          quantity: "10",
          price: "10",
        },
        {
          id: "s1",
          transactionDate: "2024-06-02",
          transactionType: "sell",
          quantity: "10",
          price: "12",
        },
        {
          id: "b2",
          transactionDate: "2026-03-02",
          transactionType: "buy",
          quantity: "4",
          price: "14",
        },
      ]),
    ).toEqual({ date: "2026-03-02", startType: "buy" });
  });

  it("keeps an opening balance as the start when the lot never flattened", () => {
    expect(
      currentHoldingOpen([
        {
          id: "o1",
          transactionDate: "2026-03-02",
          transactionType: "opening_balance",
          quantity: "20",
          price: "12",
        },
        {
          id: "b1",
          transactionDate: "2026-04-10",
          transactionType: "buy",
          quantity: "5",
          price: "13",
        },
      ]),
    ).toEqual({ date: "2026-03-02", startType: "opening_balance" });
  });
});

describe("slicePriceHistoryForRange", () => {
  const longHistory = Array.from({ length: 120 }, (_, index) => {
    const day = new Date(Date.UTC(2025, 0, 1 + index));
    return { date: day.toISOString().slice(0, 10), close: 10 + index };
  });

  it("keeps the last 90 bars on the 90-day chip", () => {
    const sliced = slicePriceHistoryForRange(
      longHistory,
      POSITION_CHART_RANGE_90D,
      "2025-01-01",
    );
    expect(sliced).toHaveLength(90);
    expect(sliced.at(-1)?.close).toBe(10 + 119);
  });

  it("starts the holding window at the first event when the tape covers it", () => {
    const sliced = slicePriceHistoryForRange(
      HISTORY,
      POSITION_CHART_RANGE_HOLDING,
      "2026-06-23",
    );
    expect(sliced[0]?.date).toBe("2026-06-23");
    expect(sliced).toHaveLength(3);
  });
});

describe("shouldExtendPositionHistory", () => {
  it("extends a short tape or a tape that starts after the first Kauf", () => {
    expect(
      shouldExtendPositionHistory({
        storedDays: 126,
        tapeStartsAfterFirstEvent: false,
      }),
    ).toBe(true);
    expect(
      shouldExtendPositionHistory({
        storedDays: 250,
        tapeStartsAfterFirstEvent: true,
      }),
    ).toBe(true);
  });

  it("does not extend a full 2y tape", () => {
    expect(
      shouldExtendPositionHistory({
        storedDays: 504,
        tapeStartsAfterFirstEvent: true,
      }),
    ).toBe(false);
  });

  it("does not extend a 200-day tape that already covers the first Kauf", () => {
    expect(
      shouldExtendPositionHistory({
        storedDays: 200,
        tapeStartsAfterFirstEvent: false,
      }),
    ).toBe(false);
  });
});

describe("tapeStartsAfterFirstEvent", () => {
  it("is true when the first Kauf is before the stored tape", () => {
    expect(tapeStartsAfterFirstEvent(HISTORY, "2025-01-01")).toBe(true);
    expect(tapeStartsAfterFirstEvent(HISTORY, "2026-05-22")).toBe(false);
  });
});

describe("computeSimpleMovingAverage", () => {
  it("stays null until the window is full, then averages", () => {
    expect(computeSimpleMovingAverage([1, 2, 3, 4], 3)).toEqual([
      null,
      null,
      2,
      3,
    ]);
  });

  it("does not invent a 200-day series from a short tape", () => {
    const short = Array.from({ length: 126 }, () => 15);
    const sma = computeSimpleMovingAverage(short, 200);
    expect(sma.every((value) => value == null)).toBe(true);
  });
});

describe("buildPositionChartOverlay SMA", () => {
  it("stamps 200-day SMA only when lookback is long enough", () => {
    const uniqueLookback = Array.from({ length: 200 }, (_, index) => {
      const day = new Date(Date.UTC(2025, 0, 1 + index));
      return {
        date: day.toISOString().slice(0, 10),
        close: 10,
      };
    });
    const visible = uniqueLookback.slice(-10);
    const overlay = buildPositionChartOverlay({
      priceHistory: visible,
      transactions: [],
      smaLookbackHistory: uniqueLookback,
      smaPeriod: 200,
    });
    expect(overlay.hasSma200).toBe(true);
    expect(overlay.points.at(-1)?.sma200).toBe(10);
  });

  it("omits SMA when the stored tape is shorter than 200 bars", () => {
    const overlay = buildPositionChartOverlay({
      priceHistory: HISTORY,
      transactions: [],
      smaLookbackHistory: HISTORY,
      smaPeriod: 200,
    });
    expect(overlay.hasSma200).toBe(false);
    expect(overlay.points.every((point) => point.sma200 == null)).toBe(true);
  });
});

describe("shouldShowPriceChartAvgCost", () => {
  const closes = [14.2, 16.1];

  it("keeps a level inside the series", () => {
    expect(shouldShowPriceChartAvgCost(15, closes)).toBe(true);
  });

  it("keeps a nearby level that would not flatten the plot", () => {
    expect(shouldShowPriceChartAvgCost(12.4, closes)).toBe(true);
  });

  it("hides a distant level that would crush the 90-day move", () => {
    expect(shouldShowPriceChartAvgCost(4, closes)).toBe(false);
  });
});
