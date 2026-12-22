import { describe, expect, it } from "vitest";

import {
  buildAnchoredCashBalanceHistory,
  buildCashBalanceHistory,
  cashBalancePeriodChange,
  ensureCashBalanceChartPoints,
  logbookCashHistoryIsSnapshotOnly,
} from "@/lib/captain/fleet/fleet-cash-balance-history-shared";

function windowStart(referenceDate: string, windowDays: number): string {
  const refMs = Date.parse(`${referenceDate}T12:00:00.000Z`);
  return new Date(refMs - windowDays * 86_400_000).toISOString().slice(0, 10);
}

describe("buildCashBalanceHistory", () => {
  it("replays opening balance and transfers within the window", () => {
    const points = buildCashBalanceHistory(
      [
        {
          transactionDate: "2026-05-01",
          transactionType: "opening_balance",
          quantity: 1000,
        },
        {
          transactionDate: "2026-06-15",
          transactionType: "transfer_in",
          quantity: 250,
        },
        {
          transactionDate: "2026-07-01",
          transactionType: "transfer_out",
          quantity: 100,
        },
      ],
      { referenceDate: "2026-07-10", windowDays: 90, currentBalance: 1150 },
    );

    expect(points).toEqual([
      { date: windowStart("2026-07-10", 90), balance: 1000 },
      { date: "2026-05-01", balance: 1000 },
      { date: "2026-06-15", balance: 1250 },
      { date: "2026-07-01", balance: 1150 },
      { date: "2026-07-10", balance: 1150 },
    ]);
  });

  it("carries the pre-window saldo across the full window", () => {
    const points = buildCashBalanceHistory(
      [
        {
          transactionDate: "2025-01-01",
          transactionType: "opening_balance",
          quantity: 500,
        },
        {
          transactionDate: "2026-07-01",
          transactionType: "transfer_in",
          quantity: 50,
        },
      ],
      { referenceDate: "2026-07-10", windowDays: 90, currentBalance: 550 },
    );

    expect(points).toEqual([
      { date: windowStart("2026-07-10", 90), balance: 500 },
      { date: "2026-07-01", balance: 550 },
      { date: "2026-07-10", balance: 550 },
    ]);
  });

  it("holds a lone snapshot flat across the window", () => {
    const points = buildCashBalanceHistory([], {
      referenceDate: "2026-10-07",
      windowDays: 90,
      currentBalance: 60.87,
    });

    expect(points).toEqual([
      { date: windowStart("2026-10-07", 90), balance: 60.87 },
      { date: "2026-10-07", balance: 60.87 },
    ]);
  });
});

describe("buildAnchoredCashBalanceHistory", () => {
  it("walks Giro bookings back from the bank snapshot", () => {
    const points = buildAnchoredCashBalanceHistory(
      [
        { date: "2026-01-02", signed: -500 },
        { date: "2026-08-03", signed: -100 },
        { date: "2026-10-06", signed: 50 },
      ],
      {
        endBalance: 1871.03,
        endDate: "2026-10-06",
        referenceDate: "2026-10-07",
        windowDays: 90,
      },
    );

    expect(points).toEqual([
      { date: windowStart("2026-10-07", 90), balance: 1921.03 },
      { date: "2026-08-03", balance: 1821.03 },
      { date: "2026-10-06", balance: 1871.03 },
      { date: "2026-10-07", balance: 1871.03 },
    ]);
    expect(logbookCashHistoryIsSnapshotOnly([])).toBe(true);
    expect(
      logbookCashHistoryIsSnapshotOnly([
        {
          transactionDate: "2026-10-06",
          transactionType: "opening_balance",
          quantity: 1871.03,
        },
      ]),
    ).toBe(true);
    expect(
      logbookCashHistoryIsSnapshotOnly([
        {
          transactionDate: "2026-08-01",
          transactionType: "transfer_out",
          quantity: 10,
        },
      ]),
    ).toBe(false);
  });

  it("carries bookings after an older snapshot into the window", () => {
    const points = buildAnchoredCashBalanceHistory(
      [
        { date: "2026-02-01", signed: 100 },
        { date: "2026-05-01", signed: -40 },
      ],
      {
        endBalance: 1000,
        endDate: "2026-01-01",
        referenceDate: "2026-07-10",
        windowDays: 90,
      },
    );

    expect(points[0]).toEqual({
      date: windowStart("2026-07-10", 90),
      balance: 1100,
    });
    expect(points).toContainEqual({ date: "2026-05-01", balance: 1060 });
    expect(points.at(-1)).toEqual({ date: "2026-07-10", balance: 1060 });
  });
});

describe("ensureCashBalanceChartPoints", () => {
  it("pads a single point for chart rendering", () => {
    expect(
      ensureCashBalanceChartPoints([{ date: "2026-07-10", balance: 1200 }]),
    ).toEqual([
      { date: "2026-07-09", balance: 1200 },
      { date: "2026-07-10", balance: 1200 },
    ]);
  });
});

describe("cashBalancePeriodChange", () => {
  it("computes relative change across the series", () => {
    expect(
      cashBalancePeriodChange([
        { date: "2026-06-01", balance: 1000 },
        { date: "2026-07-01", balance: 1100 },
      ]),
    ).toBeCloseTo(0.1);
  });
});
