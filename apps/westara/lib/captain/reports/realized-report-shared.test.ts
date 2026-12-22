import { describe, expect, it } from "vitest";

import {
  type RealizedYearSummary,
  realizedSummariesToChartSeries,
} from "@/lib/captain/reports/realized-report-shared";

describe("realizedSummariesToChartSeries", () => {
  it("sorts years ascending and maps gross/net P&L", () => {
    const years: RealizedYearSummary[] = [
      {
        year: 2024,
        count: 2,
        totalGrossPnl: 1_200,
        totalNetPnl: 1_000,
        grossPct: 5,
        netPct: 4,
        winners: 2,
        losers: 0,
        avgHoldingDays: 30,
      },
      {
        year: 2022,
        count: 1,
        totalGrossPnl: -500,
        totalNetPnl: -600,
        grossPct: -2,
        netPct: -3,
        winners: 0,
        losers: 1,
        avgHoldingDays: 14,
      },
    ];

    expect(realizedSummariesToChartSeries(years)).toEqual([
      { year: 2022, grossPnl: -500, netPnl: -600 },
      { year: 2024, grossPnl: 1_200, netPnl: 1_000 },
    ]);
  });
});
