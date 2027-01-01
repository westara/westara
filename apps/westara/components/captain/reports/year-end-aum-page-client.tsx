"use client";

import dynamic from "next/dynamic";

import { YearEndAumPanel } from "@/components/captain/year-end-aum-panel";
import type {
  LivePortfolioSnapshot,
  YearEndAumRow,
  YearEndAumSummary,
  YearEndChartPoint,
} from "@/lib/captain/reports/aum-report-shared";

const AumSeriesChart = dynamic(
  () =>
    import("@/components/captain/aum-series-chart").then(
      (mod) => mod.AumSeriesChart,
    ),
  { ssr: false },
);

type YearEndAumPageClientProps = {
  rows: YearEndAumRow[];
  summary: YearEndAumSummary;
  chartSeries: YearEndChartPoint[];
  liveSnapshot: LivePortfolioSnapshot;
  snapshotYear: number;
  baseCurrency?: string;
};

export function YearEndAumPageClient({
  rows,
  summary,
  chartSeries,
  liveSnapshot,
  snapshotYear,
  baseCurrency = "EUR",
}: YearEndAumPageClientProps) {
  return (
    <div className="reports-toolbar-table-stack">
      <div className="reports-chart-panel">
        <AumSeriesChart
          yearEndSeries={chartSeries}
          baseCurrency={baseCurrency}
        />
      </div>

      <YearEndAumPanel
        rows={rows}
        summary={summary}
        liveSnapshot={liveSnapshot}
        snapshotYear={snapshotYear}
        baseCurrency={baseCurrency}
      />
    </div>
  );
}
