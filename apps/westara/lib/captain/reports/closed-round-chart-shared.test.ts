import { describe, expect, it } from "vitest";

import {
  buildFillPathFromEvents,
  filterEventsToRound,
  marketTapeCoversRound,
  resolveClosedRoundChartSeries,
  slicePriceHistoryBetween,
} from "@/lib/captain/reports/closed-round-chart-shared";

const HISTORY = [
  { date: "2026-01-02", close: 10 },
  { date: "2026-03-02", close: 12 },
  { date: "2026-06-02", close: 14 },
  { date: "2026-09-02", close: 11 },
];

describe("slicePriceHistoryBetween", () => {
  it("keeps bars inside the round, inclusive", () => {
    expect(
      slicePriceHistoryBetween(HISTORY, "2026-03-02", "2026-06-02").map(
        (row) => row.date,
      ),
    ).toEqual(["2026-03-02", "2026-06-02"]);
  });
});

describe("filterEventsToRound", () => {
  it("drops dividends and events outside the window", () => {
    const events = [
      {
        id: "b",
        transactionDate: "2026-03-02",
        transactionType: "buy",
        quantity: "10",
        price: "12",
      },
      {
        id: "d",
        transactionDate: "2026-04-01",
        transactionType: "dividend",
        quantity: "0",
        price: null,
      },
      {
        id: "s",
        transactionDate: "2026-06-02",
        transactionType: "sell",
        quantity: "10",
        price: "14",
      },
      {
        id: "later",
        transactionDate: "2026-09-02",
        transactionType: "buy",
        quantity: "1",
        price: "11",
      },
    ];
    expect(
      filterEventsToRound(events, "2026-03-02", "2026-06-02").map(
        (row) => row.id,
      ),
    ).toEqual(["b", "s"]);
  });
});

describe("buildFillPathFromEvents", () => {
  it("uses fill prices when there is no market tape", () => {
    expect(
      buildFillPathFromEvents([
        {
          id: "b",
          transactionDate: "2026-03-02",
          transactionType: "buy",
          quantity: "10",
          price: "12.5",
        },
        {
          id: "s",
          transactionDate: "2026-06-02",
          transactionType: "sell",
          quantity: "10",
          price: "14",
        },
      ]),
    ).toEqual([
      { date: "2026-03-02", close: 12.5 },
      { date: "2026-06-02", close: 14 },
    ]);
  });
});

describe("resolveClosedRoundChartSeries", () => {
  it("prefers the stored market tape when it covers the round", () => {
    const resolved = resolveClosedRoundChartSeries({
      priceHistory: HISTORY,
      events: [
        {
          id: "b",
          transactionDate: "2026-03-02",
          transactionType: "buy",
          quantity: "10",
          price: "99",
        },
      ],
      openDate: "2026-03-02",
      closeDate: "2026-06-02",
    });
    expect(resolved.usedFillPath).toBe(false);
    expect(resolved.visibleHistory.map((row) => row.close)).toEqual([12, 14]);
  });

  it("falls back to fills when the tape misses the window", () => {
    const resolved = resolveClosedRoundChartSeries({
      priceHistory: [],
      events: [
        {
          id: "b",
          transactionDate: "2024-01-15",
          transactionType: "buy",
          quantity: "2",
          price: "8",
        },
        {
          id: "s",
          transactionDate: "2024-06-15",
          transactionType: "sell",
          quantity: "2",
          price: "9.5",
        },
      ],
      openDate: "2024-01-15",
      closeDate: "2024-06-15",
    });
    expect(resolved.usedFillPath).toBe(true);
    expect(resolved.visibleHistory).toHaveLength(2);
  });

  it("uses fills when only one mid-round market bar exists", () => {
    const resolved = resolveClosedRoundChartSeries({
      priceHistory: [{ date: "2026-04-15", close: 13 }],
      events: [
        {
          id: "b",
          transactionDate: "2026-03-02",
          transactionType: "buy",
          quantity: "10",
          price: "12",
        },
        {
          id: "s",
          transactionDate: "2026-06-02",
          transactionType: "sell",
          quantity: "10",
          price: "14",
        },
      ],
      openDate: "2026-03-02",
      closeDate: "2026-06-02",
    });
    expect(resolved.usedFillPath).toBe(true);
    expect(resolved.visibleHistory.map((row) => row.close)).toEqual([12, 14]);
  });
});

describe("marketTapeCoversRound", () => {
  it("accepts a weekend snap around the open and close", () => {
    expect(
      marketTapeCoversRound(
        [{ date: "2026-03-02" }, { date: "2026-06-01" }],
        "2026-02-28",
        "2026-06-02",
      ),
    ).toBe(true);
  });

  it("rejects a single interior bar", () => {
    expect(
      marketTapeCoversRound(
        [{ date: "2026-04-15" }],
        "2026-03-02",
        "2026-06-02",
      ),
    ).toBe(false);
  });
});
