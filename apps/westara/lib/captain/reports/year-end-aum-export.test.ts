import { describe, expect, it } from "vitest";

import type {
  YearEndAumRow,
  YearEndAumSummary,
} from "@/lib/captain/reports/aum-report-shared";
import {
  buildYearEndAumPdf,
  type YearEndAumPdfLabels,
} from "@/lib/captain/reports/year-end-aum-export";

const labels: YearEndAumPdfLabels = {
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
  title: "Year-end AUM",
  heroLabel: "Latest year-end wealth",
  allTimeGrowth: "All-time growth",
  bestYoy: "Best YoY",
  worstYoy: "Worst YoY",
  chartTitle: "Wealth over years",
  colYear: "Year",
  colStocks: "Stocks",
  colBtc: "BTC",
  colCash: "Cash",
  colTaxRefund: "Tax refund",
  colTotal: "Total AUM",
  colYoy: "YoY %",
  exactDec31: "Exact Dec 31",
  nearYearEnd: "Near year-end",
};

const rows: YearEndAumRow[] = [
  {
    year: 2024,
    asOfDate: "2024-12-31",
    totalAum: 200_000,
    stocksEur: 150_000,
    btcEur: 30_000,
    cashEur: 20_000,
    taxRefundEur: 0,
    btcWeightPct: 15,
    notes: null,
    confirmedAt: "2025-01-01",
    updatedAt: "2025-01-01",
    yoyChange: null,
    yoyChangePct: null,
    isExactDec31: true,
  },
  {
    year: 2025,
    asOfDate: "2025-12-31",
    totalAum: 250_000,
    stocksEur: 180_000,
    btcEur: 40_000,
    cashEur: 30_000,
    taxRefundEur: 0,
    btcWeightPct: 16,
    notes: null,
    confirmedAt: "2026-01-01",
    updatedAt: "2026-01-01",
    yoyChange: 50_000,
    yoyChangePct: 25,
    isExactDec31: true,
  },
];

const summary: YearEndAumSummary = {
  latestYear: 2025,
  latestAum: 250_000,
  allTimeGrowthEur: 50_000,
  allTimeGrowthPct: 25,
  bestYear: 2025,
  bestYoyPct: 25,
  worstYear: 2025,
  worstYoyPct: 25,
  lastUpdatedAt: null,
};

describe("buildYearEndAumPdf", () => {
  it("produces a non-empty PDF with year-span filename", async () => {
    const result = await buildYearEndAumPdf({
      rows,
      summary,
      chartSeries: [
        {
          year: "2024",
          totalAum: 200_000,
          stocksEur: 150_000,
          btcEur: 30_000,
          cashEur: 20_000,
          taxRefundEur: 0,
        },
        {
          year: "2025",
          totalAum: 250_000,
          stocksEur: 180_000,
          btcEur: 40_000,
          cashEur: 30_000,
          taxRefundEur: 0,
        },
      ],
      captainName: "Captain",
      locale: "en",
      labels,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.filename).toBe("year-end-aum-2024-2025.pdf");
    expect(result.build.byteLength).toBeGreaterThan(2_000);
    expect(result.meta.kind).toBe("year_end_aum");
    expect(result.meta.rowCount).toBe(2);
    const header = new Uint8Array(
      await result.build.blob.slice(0, 5).arrayBuffer(),
    );
    expect(String.fromCharCode(...header)).toBe("%PDF-");
  });

  it("returns empty_rows without throwing", async () => {
    const result = await buildYearEndAumPdf({
      rows: [],
      summary,
      chartSeries: [],
      captainName: "Captain",
      locale: "en",
      labels,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("empty_rows");
  });
});
