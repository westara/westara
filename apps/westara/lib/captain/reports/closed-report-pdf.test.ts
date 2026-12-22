import { describe, expect, it } from "vitest";

import type { ClosedPositionRow } from "@/lib/captain/reports/closed-positions-shared";
import {
  buildClosedReportPdf,
  type ClosedReportPdfLabels,
} from "@/lib/captain/reports/closed-report-pdf";

const labels: ClosedReportPdfLabels = {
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
  title: "Closed positions",
  heroLabel: "Net realized",
  closes: "Closes",
  grossPnl: "Gross P&L",
  avgHold: "Avg hold",
  dividends: "Dividends",
  fees: "Fees + tax {fees}",
  winLossHint: "{wins}W / {losses}L · gross trade",
  topWinners: "Top winners",
  topLosers: "Top losers",
  detailTitle: "Positions",
  colSymbol: "Symbol",
  colAccount: "Account",
  colClose: "Close",
  colDays: "Days",
  colNet: "Net",
  colPct: "%",
  daysUnit: "days",
  scopeLine: "{year} · {count} closes · Fees {fees}",
};

const row: ClosedPositionRow = {
  id: "1",
  symbol: "AAPL",
  name: "Apple",
  accountId: "a",
  accountName: "IBKR",
  accountColor: null,
  quantity: 10,
  sharesTotal: 10,
  openDate: "2024-01-01",
  closeDate: "2025-06-01",
  openPrice: 100,
  closePrice: 150,
  avgCostPerShare: 100,
  avgSellPricePerShare: 150,
  pnlPerShare: 50,
  costBasis: 1000,
  feesTotal: 5,
  tradeTaxTotal: 0,
  proceeds: 1500,
  realizedPnl: 495,
  realizedPct: 49.5,
  netPnlEur: 495,
  dividendsNetEur: 20,
  dividendTaxTotal: 0,
  dividendYieldPct: 2,
  holdingDays: 500,
  notes: null,
};

describe("buildClosedReportPdf", () => {
  it("builds a PDF for closed rows", async () => {
    const result = await buildClosedReportPdf({
      rows: [
        row,
        { ...row, id: "2", symbol: "MSFT", netPnlEur: -100, realizedPnl: -100 },
      ],
      year: 2025,
      locale: "en",
      labels,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.filename).toBe("closed-positions-2025.pdf");
    expect(result.meta.kind).toBe("closed");
    const header = new Uint8Array(
      await result.build.blob.slice(0, 5).arrayBuffer(),
    );
    expect(String.fromCharCode(...header)).toBe("%PDF-");
  });

  it("returns empty_rows for no data", async () => {
    const result = await buildClosedReportPdf({
      rows: [],
      year: 2025,
      locale: "en",
      labels,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("empty_rows");
  });
});
