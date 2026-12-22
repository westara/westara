import { describe, expect, it } from "vitest";

import { mergeAumSeriesByDate } from "@/lib/captain/reports/aum-series-shared";

describe("mergeAumSeriesByDate", () => {
  it("sums two people's marked value on the same day", () => {
    const merged = mergeAumSeriesByDate([
      {
        date: "2026-08-01",
        totalAum: 100,
        dayChange: 4,
        dayChangePct: 4,
        cashAum: 20,
        investedAum: 80,
        statementAum: 10,
      },
      {
        date: "2026-08-01",
        totalAum: 50,
        dayChange: 1,
        dayChangePct: 2,
        cashAum: 10,
        investedAum: 40,
        statementAum: 5,
      },
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.totalAum).toBe(150);
    expect(merged[0]?.dayChange).toBe(5);
    expect(merged[0]?.cashAum).toBe(30);
    expect(merged[0]?.investedAum).toBe(120);
    expect(merged[0]?.statementAum).toBe(15);
  });

  it("keeps statementAum null when merging a recorded snapshot with a legacy one", () => {
    const merged = mergeAumSeriesByDate([
      {
        date: "2026-08-01",
        totalAum: 100,
        dayChange: null,
        dayChangePct: null,
        statementAum: 0,
      },
      {
        date: "2026-08-01",
        totalAum: 50,
        dayChange: null,
        dayChangePct: null,
        statementAum: null,
      },
    ]);
    expect(merged[0]?.statementAum).toBeNull();
  });

  it("recomputes household BTC weight from summed EUR", () => {
    const merged = mergeAumSeriesByDate([
      {
        date: "2026-08-01",
        totalAum: 100,
        dayChange: null,
        dayChangePct: null,
        btcWeight: 20,
      },
      {
        date: "2026-08-01",
        totalAum: 50,
        dayChange: null,
        dayChangePct: null,
        btcWeight: 10,
      },
    ]);
    // 20 + 5 = 25 BTC EUR on 150 total → 16.666…%
    expect(merged[0]?.btcWeight).toBeCloseTo((25 / 150) * 100);
  });

  it("recomputes pct from consecutive household totals", () => {
    const merged = mergeAumSeriesByDate([
      {
        date: "2026-08-01",
        totalAum: 100,
        dayChange: null,
        dayChangePct: null,
      },
      {
        date: "2026-08-02",
        totalAum: 110,
        dayChange: null,
        dayChangePct: null,
      },
    ]);
    expect(merged[1]?.dayChangePct).toBeCloseTo(10);
  });
});
