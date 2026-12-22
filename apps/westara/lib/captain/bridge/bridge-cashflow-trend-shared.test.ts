import { describe, expect, it } from "vitest";

import { bridgeCashflowTrendSummary } from "@/lib/captain/bridge/bridge-cashflow-trend-shared";

describe("bridgeCashflowTrendSummary (line under the Saldo chart)", () => {
  const point = (month: number, net: number) => ({
    year: 2026,
    month,
    label: `M${month}`,
    incomeActual: 0,
    expenseActual: 0,
    netActual: net,
  });

  it("names the best and weakest month and the average", () => {
    const summary = bridgeCashflowTrendSummary([
      point(1, -300),
      point(2, 400),
      point(3, -900),
      point(4, 200),
    ]);
    expect(summary?.best.label).toBe("M2");
    expect(summary?.worst.label).toBe("M3");
    expect(summary?.average).toBeCloseTo(-150, 9);
    expect(summary?.months).toBe(4);
  });

  it("leaves the open month out: it is not finished", () => {
    const summary = bridgeCashflowTrendSummary(
      [point(10, 100), point(11, 300), point(12, -5000)],
      { year: 2026, month: 12 },
    );
    expect(summary?.worst.label).toBe("M10");
    expect(summary?.average).toBeCloseTo(200, 9);
    expect(summary?.months).toBe(2);
  });

  it("says nothing below two closed months", () => {
    expect(
      bridgeCashflowTrendSummary([point(11, 300), point(12, 10)], {
        year: 2026,
        month: 12,
      }),
    ).toBeNull();
    expect(bridgeCashflowTrendSummary([])).toBeNull();
  });
});
