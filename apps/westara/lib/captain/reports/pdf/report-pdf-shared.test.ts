import { describe, expect, it } from "vitest";

import type { ClosedPositionRow } from "@/lib/captain/reports/closed-positions-shared";
import type { DividendRow } from "@/lib/captain/reports/dividends-shared";
import {
  rankClosedRowsForPdf,
  rankDividendRowsForPdf,
  reportPdfFormatEur,
  reportPdfFormatPct,
  reportPdfFormatSignedEur,
  reportPdfSafeText,
  summarizeClosedPositionsForPdf,
  summarizeDividendsForPdf,
} from "@/lib/captain/reports/pdf/report-pdf-shared";

function closedRow(
  overrides: Partial<ClosedPositionRow> &
    Pick<ClosedPositionRow, "id" | "symbol">,
): ClosedPositionRow {
  return {
    name: null,
    accountId: "a1",
    accountName: "Broker",
    accountColor: null,
    quantity: 10,
    sharesTotal: 10,
    openDate: "2024-01-01",
    closeDate: "2025-06-01",
    openPrice: 100,
    closePrice: 120,
    avgCostPerShare: 100,
    avgSellPricePerShare: 120,
    pnlPerShare: 20,
    costBasis: 1000,
    feesTotal: 5,
    tradeTaxTotal: 0,
    proceeds: 1200,
    realizedPnl: 200,
    realizedPct: 20,
    netPnlEur: 195,
    dividendsNetEur: 10,
    dividendTaxTotal: 0,
    dividendYieldPct: null,
    holdingDays: 500,
    notes: null,
    ...overrides,
  };
}

function dividendRow(
  overrides: Partial<DividendRow> & Pick<DividendRow, "id" | "symbol">,
): DividendRow {
  return {
    name: null,
    accountId: "a1",
    accountName: "Broker",
    accountColor: null,
    paymentDate: "2025-03-15",
    amount: 100,
    currency: "EUR",
    amountEur: 100,
    withholdingTax: 15,
    netEur: 85,
    notes: null,
    source: "logbook",
    ...overrides,
  };
}

describe("reportPdfSafeText", () => {
  it("keeps NBSP inside numbers and uses a plain minus", () => {
    expect(reportPdfSafeText("€1\u00A0000\u221250")).toBe("€1\u00A0000-50");
  });

  it("drops word-joiners so signs stay glued to digits", () => {
    expect(reportPdfSafeText("-\u20600,63 %")).toBe("-0,63 %");
  });
});

describe("reportPdfFormat*", () => {
  it("formats money and percents", () => {
    expect(reportPdfFormatEur(1200, "en")).toMatch(/1/);
    expect(reportPdfFormatSignedEur(-50, "en")).toMatch(/-/);
    expect(reportPdfFormatPct(12.5, "en")).toMatch(/\+/);
    expect(reportPdfFormatEur(null, "de")).toBe("–");
  });
});

describe("summarizeClosedPositionsForPdf", () => {
  it("computes win rate from gross trade P&L and averages", () => {
    const summary = summarizeClosedPositionsForPdf([
      closedRow({
        id: "1",
        symbol: "A",
        netPnlEur: 100,
        realizedPnl: 100,
        holdingDays: 10,
      }),
      closedRow({
        id: "2",
        symbol: "B",
        netPnlEur: -50,
        realizedPnl: -50,
        holdingDays: 20,
      }),
      closedRow({
        id: "3",
        symbol: "C",
        netPnlEur: 0,
        realizedPnl: 0,
        holdingDays: null,
      }),
    ]);
    expect(summary.count).toBe(3);
    expect(summary.winCount).toBe(1);
    expect(summary.lossCount).toBe(1);
    expect(summary.winRatePct).toBe(50);
    expect(summary.avgHoldDays).toBe(15);
    expect(summary.netPnl).toBe(50);
    expect(summary.grossPnl).toBe(50);
  });

  it("classifies wins by gross even when net flips sign", () => {
    // Gross +10, fees push net negative — still a gross winner (page KPI).
    const summary = summarizeClosedPositionsForPdf([
      closedRow({
        id: "1",
        symbol: "A",
        realizedPnl: 10,
        netPnlEur: -5,
        feesTotal: 15,
        tradeTaxTotal: 0,
      }),
    ]);
    expect(summary.winCount).toBe(1);
    expect(summary.lossCount).toBe(0);
    expect(summary.grossPnl).toBe(10);
    expect(summary.netPnl).toBe(-5);
    expect(summary.fees).toBe(15);
  });
});

describe("rankClosedRowsForPdf", () => {
  it("orders by absolute impact and truncates", () => {
    const ranked = rankClosedRowsForPdf(
      [
        closedRow({ id: "1", symbol: "A", netPnlEur: 10 }),
        closedRow({ id: "2", symbol: "B", netPnlEur: -500 }),
        closedRow({ id: "3", symbol: "C", netPnlEur: 100 }),
      ],
      2,
    );
    expect(ranked.rows.map((r) => r.symbol)).toEqual(["B", "C"]);
    expect(ranked.truncated).toBe(true);
    expect(ranked.total).toBe(3);
  });
});

describe("summarizeDividendsForPdf", () => {
  it("rolls up gross net and top payers", () => {
    const summary = summarizeDividendsForPdf([
      dividendRow({ id: "1", symbol: "AAPL", netEur: 100, amountEur: 120 }),
      dividendRow({ id: "2", symbol: "AAPL", netEur: 50, amountEur: 60 }),
      dividendRow({ id: "3", symbol: "MSFT", netEur: 80, amountEur: 100 }),
    ]);
    expect(summary.count).toBe(3);
    expect(summary.uniqueSymbols).toBe(2);
    expect(summary.netEur).toBe(230);
    expect(summary.topPayers[0]?.symbol).toBe("AAPL");
  });
});

describe("rankDividendRowsForPdf", () => {
  it("sorts by payment date desc and truncates", () => {
    const ranked = rankDividendRowsForPdf(
      [
        dividendRow({ id: "1", symbol: "A", paymentDate: "2025-01-01" }),
        dividendRow({ id: "2", symbol: "B", paymentDate: "2025-06-01" }),
      ],
      1,
    );
    expect(ranked.rows[0]?.symbol).toBe("B");
    expect(ranked.truncated).toBe(true);
  });
});
