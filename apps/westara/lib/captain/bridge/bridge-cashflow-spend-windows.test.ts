import { describe, expect, it } from "vitest";
import type { BridgeCashflowTrendPoint } from "@/lib/captain/bridge/bridge-cashflow-trend-shared";
import { buildBridgeCashflowSpendWindows } from "@/lib/captain/bridge/bridge-monthly-recap-shared";

function point(month: number, expense: number): BridgeCashflowTrendPoint {
  return {
    year: 2026,
    month,
    label: `M${month}`,
    incomeActual: 0,
    expenseActual: expense,
    netActual: -expense,
  };
}

describe("buildBridgeCashflowSpendWindows", () => {
  it("sums the chart months and drops transfers and months outside the window", () => {
    const windows = buildBridgeCashflowSpendWindows(
      [
        {
          year: 2026,
          month: 1,
          category: "Rent",
          flow: "expense",
          actual: 500,
        },
        {
          year: 2026,
          month: 9,
          category: "Rent",
          flow: "expense",
          actual: 100,
        },
        {
          year: 2026,
          month: 10,
          category: "Projects",
          flow: "expense",
          actual: 300,
        },
        {
          year: 2026,
          month: 10,
          category: "Account transfer",
          flow: "expense",
          actual: 9000,
        },
      ],
      [point(8, 40), point(9, 100), point(10, 300)],
    );
    expect(windows.sixMonth.map((row) => row.category)).toEqual([
      "Projects",
      "Rent",
    ]);
    expect(windows.sixMonth[0]?.weightPct).toBe(75);
    expect(windows.year).toEqual(windows.sixMonth);
  });
});
