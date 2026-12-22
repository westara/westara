/** Client-safe realized P&L rollup by year. */

export type RealizedYearSummary = {
  year: number;
  count: number;
  totalGrossPnl: number;
  totalNetPnl: number;
  grossPct: number | null;
  netPct: number | null;
  winners: number;
  losers: number;
  avgHoldingDays: number | null;
};

export type RealizedChartPoint = {
  year: number;
  grossPnl: number;
  netPnl: number;
};

export function realizedSummariesToChartSeries(
  years: RealizedYearSummary[],
): RealizedChartPoint[] {
  return [...years]
    .sort((a, b) => a.year - b.year)
    .map((row) => ({
      year: row.year,
      grossPnl: row.totalGrossPnl,
      netPnl: row.totalNetPnl,
    }));
}

export type RealizedReportTotals = {
  allTimeGrossPnl: number;
  allTimeNetPnl: number;
  allTimeGrossPct: number | null;
  allTimeNetPct: number | null;
  ytdYear: number;
  ytdGrossPnl: number;
  ytdNetPnl: number;
  ytdGrossPct: number | null;
  ytdNetPct: number | null;
  yearCount: number;
  /** Logbook sell events that produced realized P&L (incl. partial exits). */
  sellCount: number;
};
