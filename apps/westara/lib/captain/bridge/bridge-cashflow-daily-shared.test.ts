import { describe, expect, it } from "vitest";

import {
  bridgeCashflowDailyIso,
  bridgeCashflowDailyShowLabel,
  buildBridgeCashflowDailyPair,
  buildBridgeCashflowDailyPlot,
  buildBridgeCashflowDailySeries,
} from "@/lib/captain/bridge/bridge-cashflow-daily-shared";
import type { BridgeCashflowTrendPoint } from "@/lib/captain/bridge/bridge-cashflow-trend-shared";
import {
  listBridgeCashflowChartWindows,
  parseBridgeCashflowTrendWindow,
  resolveBridgeCashflowTrendWindow,
  sliceBridgeCashflowTrendPoints,
} from "@/lib/captain/bridge/bridge-cashflow-trend-shared";

function expense(date: string, amount: number, category = "Groceries") {
  return {
    date,
    flow: "expense" as const,
    amount,
    category,
  };
}

function fill(
  start: string,
  end: string,
  amount: number,
  overrides: Record<string, number> = {},
) {
  const rows = [];
  let cursor = start;
  while (cursor <= end) {
    rows.push(expense(cursor, overrides[cursor] ?? amount));
    const [year, month, day] = cursor.split("-").map(Number);
    const next = new Date(
      Date.UTC(year ?? 1970, (month ?? 1) - 1, (day ?? 1) + 1),
    );
    cursor = bridgeCashflowDailyIso(
      next.getUTCFullYear(),
      next.getUTCMonth() + 1,
      next.getUTCDate(),
    );
  }
  return rows;
}

describe("buildBridgeCashflowDailySeries", () => {
  it("marks a day more than 35% above the 28-day average and hatches today", () => {
    const bookings = [
      ...fill("2026-09-27", "2026-10-24", 100, { "2026-10-14": 400 }),
      expense("2026-10-25", 20),
    ];
    const series = buildBridgeCashflowDailySeries({
      bookings,
      year: 2026,
      month: 10,
      throughDay: 25,
      historyFrom: "2026-09-01",
      partialDay: 25,
    });
    expect(series).not.toBeNull();
    if (!series) return;
    expect(series.throughDay).toBe(25);
    expect(series.points).toHaveLength(25);
    expect(series.avgPerDay).toBeCloseTo(3100 / 28, 5);
    const spike = series.points.find((point) => point.day === 14);
    const quiet = series.points.find((point) => point.day === 13);
    const today = series.points.find((point) => point.day === 25);
    expect(spike?.aboveAvg).toBe(true);
    expect(quiet?.aboveAvg).toBe(false);
    expect(today).toMatchObject({
      expense: 20,
      aboveAvg: false,
      partial: true,
    });
  });

  it("drops transfers, split identities, and days after throughDay", () => {
    const series = buildBridgeCashflowDailySeries({
      bookings: [
        expense("2026-10-02", 40),
        expense("2026-10-03", 9000, "Account transfer"),
        {
          date: "2026-10-04",
          flow: "expense" as const,
          amount: 400,
          category: "Rent",
          splitRole: "identity" as const,
        },
        expense("2026-10-20", 80),
      ],
      year: 2026,
      month: 10,
      throughDay: 12,
      historyFrom: "2026-10-01",
      partialDay: 12,
    });
    expect(series?.points.map((point) => point.expense)).toEqual([
      0, 40, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    expect(series?.avgPerDay).toBeNull();
  });

  it("returns null when the month has no spend", () => {
    expect(
      buildBridgeCashflowDailySeries({
        bookings: [
          {
            date: "2026-10-02",
            flow: "income",
            amount: 1000,
            category: "Salary",
          },
        ],
        year: 2026,
        month: 10,
        throughDay: 5,
        historyFrom: "2026-09-01",
      }),
    ).toBeNull();
  });
});

describe("buildBridgeCashflowDailyPair", () => {
  it("builds This through today and a closed Last month", () => {
    const pair = buildBridgeCashflowDailyPair({
      currentBookings: [expense("2026-10-03", 30)],
      previousBookings: [expense("2026-09-02", 20)],
      year: 2026,
      month: 10,
      previousYear: 2026,
      previousMonth: 9,
      asOfDay: 4,
      monthClosed: false,
    });
    expect(pair.current?.throughDay).toBe(4);
    expect(pair.current?.points.at(-1)?.partial).toBe(true);
    expect(pair.previous?.throughDay).toBe(30);
    expect(pair.previous?.points.some((point) => point.partial)).toBe(false);
  });
});

describe("buildBridgeCashflowDailyPlot", () => {
  it("draws spend upward and keeps a label on the first and last day", () => {
    const series = buildBridgeCashflowDailySeries({
      bookings: fill("2026-09-01", "2026-10-16", 50, { "2026-10-10": 400 }),
      year: 2026,
      month: 10,
      throughDay: 16,
      historyFrom: "2026-09-01",
      partialDay: 16,
    });
    expect(series).not.toBeNull();
    if (!series) return;
    const plot = buildBridgeCashflowDailyPlot(series);
    expect(plot).not.toBeNull();
    if (!plot) return;
    expect(plot.avgY).not.toBeNull();
    const spike = plot.bars.find((bar) => bar.day === 10);
    const quiet = plot.bars.find((bar) => bar.day === 9);
    expect(spike && quiet && spike.y < quiet.y).toBe(true);
    expect(spike?.tone).toBe("above");
    expect(plot.bars[0]?.showLabel).toBe(true);
    expect(plot.bars.at(-1)?.showLabel).toBe(true);
    expect(plot.bars.at(-1)?.tone).toBe("partial");
    expect(bridgeCashflowDailyShowLabel(3, 16, false)).toBe(false);
  });
});

describe("chart window chips", () => {
  const points: BridgeCashflowTrendPoint[] = [
    {
      year: 2026,
      month: 8,
      label: "Aug",
      incomeActual: 1000,
      expenseActual: 800,
      netActual: 200,
    },
    {
      year: 2026,
      month: 9,
      label: "Sep",
      incomeActual: 1000,
      expenseActual: 900,
      netActual: 100,
    },
  ];

  it("offers Monat beside 6m and ignores a stored month when daily is absent", () => {
    expect(parseBridgeCashflowTrendWindow("month")).toBe("month");
    expect(listBridgeCashflowChartWindows(points, true)).toEqual([
      "month",
      "6m",
    ]);
    expect(resolveBridgeCashflowTrendWindow("month", ["month", "6m"])).toBe(
      "month",
    );
    expect(resolveBridgeCashflowTrendWindow("month", ["6m"])).toBe("6m");
    expect(sliceBridgeCashflowTrendPoints(points, "month")).toEqual([]);
  });
});
