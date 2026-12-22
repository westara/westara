import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  type AumTapePoint,
  BRIDGE_NET_WORTH_SERIES_PAD,
  BRIDGE_NET_WORTH_SERIES_VIEW_H,
  buildBridgeNetWorthSeriesPoints,
  familyWealthTrendFromTape,
  formatBridgeNetWorthTrendRangeChip,
  scopeBridgeAumTape,
  sliceBridgeNetWorthTrend,
} from "@/lib/captain/bridge/family-wealth-shared";
import {
  composeBridgeAumTape,
  type HouseholdCashBooking,
  householdCashFlowDays,
  householdCashHistoryKeepsBooking,
  prependHouseholdCashHistory,
} from "@/lib/captain/bridge/household-cash-history-shared";

function booking(
  overrides: Partial<HouseholdCashBooking> &
    Pick<HouseholdCashBooking, "date" | "amount" | "flow">,
): HouseholdCashBooking {
  return {
    category: "Groceries",
    transferPairId: null,
    splitRole: null,
    accountType: "bank_cash",
    ...overrides,
  };
}

describe("householdCashHistoryKeepsBooking", () => {
  it("drops unpaired account transfers and keeps a paired cash leg", () => {
    expect(
      householdCashHistoryKeepsBooking(
        booking({
          date: "2026-09-01",
          amount: 1000,
          flow: "expense",
          category: "Account transfer",
        }),
      ),
    ).toBe(false);
    expect(
      householdCashHistoryKeepsBooking(
        booking({
          date: "2026-09-01",
          amount: 1000,
          flow: "expense",
          category: "Transfer",
          transferPairId: "pair-1",
        }),
      ),
    ).toBe(true);
  });

  it("drops split identity rows and non-cash accounts", () => {
    expect(
      householdCashHistoryKeepsBooking(
        booking({
          date: "2026-09-01",
          amount: 40,
          flow: "expense",
          splitRole: "identity",
        }),
      ),
    ).toBe(false);
    expect(
      householdCashHistoryKeepsBooking(
        booking({
          date: "2026-09-01",
          amount: 40,
          flow: "expense",
          accountType: "bank_portfolio",
        }),
      ),
    ).toBe(false);
  });
});

describe("householdCashFlowDays", () => {
  it("signs income and expense and sums a day", () => {
    expect(
      householdCashFlowDays([
        booking({ date: "2026-10-05", amount: 20, flow: "income" }),
        booking({ date: "2026-10-05", amount: 5, flow: "expense" }),
        booking({
          date: "2026-10-05",
          amount: 900,
          flow: "expense",
          category: "Account transfer",
        }),
      ]),
    ).toEqual([{ date: "2026-10-05", signed: 15 }]);
  });

  it("drops a cash pair that is income on both legs", () => {
    expect(
      householdCashFlowDays([
        booking({
          date: "2026-05-21",
          amount: 12_345.67,
          flow: "income",
          category: "Account transfer",
          transferPairId: "pair-double",
        }),
        booking({
          date: "2026-05-21",
          amount: 12_345.67,
          flow: "income",
          category: "Account transfer",
          transferPairId: "pair-double",
        }),
        booking({ date: "2026-05-21", amount: 12, flow: "expense" }),
      ]),
    ).toEqual([{ date: "2026-05-21", signed: -12 }]);
  });

  it("keeps a cash pair that has an income leg and an expense leg", () => {
    expect(
      householdCashFlowDays([
        booking({
          date: "2026-05-22",
          amount: 100,
          flow: "expense",
          category: "Transfer",
          transferPairId: "pair-net",
        }),
        booking({
          date: "2026-05-22",
          amount: 100,
          flow: "income",
          category: "Transfer",
          transferPairId: "pair-net",
        }),
      ]),
    ).toEqual([]);
  });

  it("keeps a cash leg that funds a depot", () => {
    expect(
      householdCashFlowDays([
        booking({
          date: "2026-05-23",
          amount: 500,
          flow: "expense",
          category: "Account transfer",
          transferPairId: "pair-depot",
        }),
        booking({
          date: "2026-05-23",
          amount: 500,
          flow: "income",
          category: "Account transfer",
          transferPairId: "pair-depot",
          accountType: "bank_portfolio",
        }),
      ]),
    ).toEqual([{ date: "2026-05-23", signed: -500 }]);
  });
});

describe("prependHouseholdCashHistory", () => {
  const tape: AumTapePoint[] = [
    {
      date: "2026-10-05",
      totalAum: 25_000,
      cashAum: 25_000,
      investedAum: 0,
    },
    {
      date: "2026-10-06",
      totalAum: 25_000,
      cashAum: 25_000,
      investedAum: 0,
    },
  ];

  it("walks back from the first snapshot and leaves that snapshot in place", () => {
    const next = prependHouseholdCashHistory(
      tape,
      [
        { date: "2026-10-05", signed: -100 },
        { date: "2026-10-01", signed: -50 },
        { date: "2026-09-30", signed: 20 },
      ],
      "2026-10-06",
    );
    const byDate = new Map(next.map((point) => [point.date, point.cashAum]));
    expect(byDate.get("2026-09-29")).toBe(25_130);
    expect(byDate.get("2026-09-30")).toBe(25_150);
    expect(byDate.get("2026-10-01")).toBe(25_100);
    expect(byDate.get("2026-10-02")).toBe(25_100);
    expect(byDate.get("2026-10-04")).toBe(25_100);
    expect(byDate.get("2026-10-05")).toBe(25_000);
    expect(byDate.get("2026-10-06")).toBe(25_000);
    expect(next[0]?.date).toBe("2026-09-29");
    expect(next.at(-1)?.date).toBe("2026-10-06");
  });

  it("walks cash only and does not copy the invested book backward", () => {
    const next = prependHouseholdCashHistory(
      [
        {
          date: "2026-10-05",
          totalAum: 1_100,
          cashAum: 100,
          investedAum: 1_000,
        },
      ],
      [{ date: "2026-10-03", signed: -10 }],
      "2026-10-06",
    );
    expect(next.map((point) => point.date)).toEqual([
      "2026-10-02",
      "2026-10-03",
      "2026-10-04",
      "2026-10-05",
    ]);
    expect(next[0]).toMatchObject({
      cashAum: 110,
      investedAum: null,
      totalAum: 110,
      cashHistory: true,
    });
    expect(next[1]).toMatchObject({
      cashAum: 100,
      totalAum: 100,
      cashHistory: true,
    });
    expect(next[2]).toMatchObject({
      cashAum: 100,
      totalAum: 100,
      cashHistory: true,
    });
    expect(next[3]).toMatchObject({
      cashAum: 100,
      investedAum: 1_000,
      totalAum: 1_100,
    });
    expect(
      scopeBridgeAumTape(next, "unified").map((point) => point.date),
    ).toEqual(["2026-10-05"]);
    expect(
      scopeBridgeAumTape(next, "household").map((point) => point.totalAum),
    ).toEqual([110, 100, 100, 100]);
  });

  it("leaves a tape with no earlier cash bookings unchanged", () => {
    expect(prependHouseholdCashHistory(tape, [], "2026-10-06")).toEqual(tape);
    expect(
      prependHouseholdCashHistory(
        tape,
        [{ date: "2026-10-06", signed: -5 }],
        "2026-10-06",
      ),
    ).toEqual(tape);
  });

  it("does not replace a snapshot that has no cash sleeve", () => {
    const legacy: AumTapePoint[] = [
      { date: "2026-10-01", totalAum: 50_000 },
      { date: "2026-10-05", totalAum: 100, cashAum: 100, investedAum: 0 },
    ];
    const next = prependHouseholdCashHistory(
      legacy,
      [{ date: "2026-10-04", signed: -10 }],
      "2026-10-06",
    );
    expect(next.find((point) => point.date === "2026-10-01")?.totalAum).toBe(
      50_000,
    );
    expect(next.find((point) => point.date === "2026-10-01")?.cashAum).toBe(
      undefined,
    );
    expect(next.find((point) => point.date === "2026-10-03")?.cashAum).toBe(
      110,
    );
    expect(next.find((point) => point.date === "2026-10-04")?.cashAum).toBe(
      100,
    );
  });
});

describe("two identical snapshots must not hide booked cash", () => {
  it("draws a sloped household line and keeps the snapshot close", () => {
    const tape = composeBridgeAumTape(
      [
        {
          date: "2026-10-05",
          totalAum: 25_000,
          cashAum: 25_000,
          investedAum: 0,
        },
        {
          date: "2026-10-06",
          totalAum: 25_000,
          cashAum: 25_000,
          investedAum: 0,
        },
      ],
      { cashAum: 25_000, investedAum: 0 },
      [
        { date: "2026-09-15", signed: -1_640.25 },
        { date: "2026-10-01", signed: 2_515.4 },
        { date: "2026-10-05", signed: -1_860.75 },
      ],
      "2026-10-06",
    );
    const scoped = scopeBridgeAumTape(tape, "household");
    const built = familyWealthTrendFromTape(scoped);
    const visible = sliceBridgeNetWorthTrend(
      {
        trendValues: built.values,
        trendLevels: built.levels,
        trendDates: built.dates,
        trendPct: built.trendPct,
        trendDirection: built.trendDirection,
      },
      "30d",
      "2026-10-06",
    );
    const levels = visible.trendLevels ?? [];
    expect(levels.length).toBeGreaterThanOrEqual(20);
    expect(Math.min(...levels)).not.toBe(Math.max(...levels));
    expect(levels.at(-1)).toBe(25_000);
    expect(formatBridgeNetWorthTrendRangeChip("30d", levels.length)).toBe(
      "30D",
    );
    const points = buildBridgeNetWorthSeriesPoints(levels);
    const floor =
      BRIDGE_NET_WORTH_SERIES_VIEW_H - BRIDGE_NET_WORTH_SERIES_PAD.bottom;
    expect(points?.some((point) => point.y < floor - 1)).toBe(true);
  });

  it("keeps the Übersicht loader on the composed tape", () => {
    const source = readFileSync(
      path.join(process.cwd(), "lib/captain/bridge/family-wealth.ts"),
      "utf8",
    );
    expect(source).toContain("loadHouseholdCashFlowDays");
    expect(source).toContain("composeBridgeAumTape");
    expect(source).toContain("repairBridgeAumTape");
    expect(source).not.toMatch(/return overlayLiveBridgeAumTape\(/);
  });
});
