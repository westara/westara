import { describe, expect, it } from "vitest";

import {
  buildRealizedReportPdf,
  type RealizedReportPdfLabels,
} from "@/lib/captain/reports/realized-report-pdf";
import type {
  RealizedReportTotals,
  RealizedYearSummary,
} from "@/lib/captain/reports/realized-report-shared";

const labels: RealizedReportPdfLabels = {
  brand: "Portfolio report",
  confidential: "Confidential",
  personalData: "Personal data",
  generatedTemplate: "Generated {date}",
  footer: "Private · westara.io",
  footerSecondary: "For personal use only",
  pageOf: "Page {page} of {total}",
  showingOf: "Showing {shown} of {total}",
  truncatedCsvHint: "Full list in CSV",
  refTemplate: "Ref {ref}",
  title: "Realized P&L",
  heroLabel: "All-time net",
  allTimeGross: "All-time gross",
  allTimeNet: "All-time net",
  ytdGross: "YTD gross",
  ytdNet: "YTD net",
  sells: "Sells",
  years: "Years",
  chartTitle: "Net by year",
  detailTitle: "Year rollup",
  colYear: "Year",
  colSells: "Sells",
  colWinLoss: "W/L",
  colGross: "Gross",
  colGrossPct: "Gross %",
  colNet: "Net",
  colNetPct: "Net %",
  colAvgHold: "Hold",
  daysUnit: "days",
};

const years: RealizedYearSummary[] = [
  {
    year: 2024,
    count: 5,
    totalGrossPnl: 10_000,
    totalNetPnl: 9_000,
    grossPct: 12,
    netPct: 11,
    winners: 3,
    losers: 2,
    avgHoldingDays: 120,
  },
  {
    year: 2025,
    count: 8,
    totalGrossPnl: 15_000,
    totalNetPnl: 14_000,
    grossPct: 8,
    netPct: 7,
    winners: 5,
    losers: 3,
    avgHoldingDays: 90,
  },
];

const totals: RealizedReportTotals = {
  allTimeGrossPnl: 25_000,
  allTimeNetPnl: 23_000,
  allTimeGrossPct: 10,
  allTimeNetPct: 9,
  ytdYear: 2025,
  ytdGrossPnl: 15_000,
  ytdNetPnl: 14_000,
  ytdGrossPct: 8,
  ytdNetPct: 7,
  yearCount: 2,
  sellCount: 13,
};

describe("buildRealizedReportPdf", () => {
  it("builds a realized PDF", async () => {
    const result = await buildRealizedReportPdf({
      years,
      totals,
      locale: "en",
      labels,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.filename).toBe("realized-pnl-2024-2025.pdf");
    expect(result.meta.kind).toBe("realized");
    const header = new Uint8Array(
      await result.build.blob.slice(0, 5).arrayBuffer(),
    );
    expect(String.fromCharCode(...header)).toBe("%PDF-");
  });

  it("returns empty_rows without throwing", async () => {
    const result = await buildRealizedReportPdf({
      years: [],
      totals: { ...totals, yearCount: 0, sellCount: 0 },
      locale: "en",
      labels,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("empty_rows");
  });
});
