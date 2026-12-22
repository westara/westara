import { describe, expect, it } from "vitest";
import {
  buildFleetReportPdf,
  type FleetReportPdfLabels,
  rankFleetRowsForPdf,
  summarizeFleetRowsForPdf,
} from "@/lib/captain/fleet/fleet-report-pdf";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";

const labels: FleetReportPdfLabels = {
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
  title: "Holdings",
  heroLabel: "Equities market value",
  positions: "Positions",
  unrealized: "Unrealized P&L",
  costBasis: "Cost basis",
  weightOfAum: "Of total AUM",
  topHoldings: "Top holdings",
  detailTitle: "Positions",
  colSymbol: "Symbol",
  colAccount: "Account",
  colQty: "Qty",
  colMarketValue: "Market value",
  colUnrealized: "Unrealized",
  colUnrealizedPct: "%",
  colWeight: "Weight",
};

function sampleRow(overrides: Partial<FleetRow> = {}): FleetRow {
  return {
    id: "holding-1",
    symbol: "AAPL",
    name: "Apple",
    accountId: "acct-1",
    accountName: "Broker",
    accountColor: null,
    ownerLabel: null,
    assetClass: "us_equity",
    currency: "USD",
    quantity: 10,
    avgCost: 100,
    costBasis: 1000,
    lastPrice: 110,
    marketValue: 1100,
    unrealizedPnl: 100,
    unrealizedPct: 10,
    sharePnl: 10,
    lastPurchaseDate: "2026-01-15",
    dayChangePct: 1.25,
    weightPct: 50,
    sector: null,
    roic: null,
    ev: null,
    ebitda: null,
    notes: null,
    momentum: {
      score: null,
      signal: null,
      rsi14: null,
      macd: null,
      macdSignal: null,
      strength52w: null,
    },
    sparklineCloses: [],
    pricingTicker: "AAPL",
    instrumentIsin: null,
    instrumentWkn: null,
    priceFeedStatus: "live",
    priceUpdatedAt: null,
    ...overrides,
  };
}

describe("summarizeFleetRowsForPdf", () => {
  it("sums market value and weight of AUM", () => {
    const summary = summarizeFleetRowsForPdf(
      [
        sampleRow({ marketValue: 1000, costBasis: 800, unrealizedPnl: 200 }),
        sampleRow({
          id: "2",
          symbol: "MSFT",
          marketValue: 500,
          costBasis: 400,
          unrealizedPnl: 100,
        }),
      ],
      2000,
    );
    expect(summary.count).toBe(2);
    expect(summary.marketValue).toBe(1500);
    expect(summary.costBasis).toBe(1200);
    expect(summary.unrealizedPnl).toBe(300);
    expect(summary.weightOfAumPct).toBe(75);
  });
});

describe("rankFleetRowsForPdf", () => {
  it("orders by market value and truncates", () => {
    const rows = Array.from({ length: 3 }, (_, i) =>
      sampleRow({
        id: String(i),
        symbol: `S${i}`,
        marketValue: (i + 1) * 100,
      }),
    );
    const ranked = rankFleetRowsForPdf(rows, 2);
    expect(ranked.rows.map((r) => r.symbol)).toEqual(["S2", "S1"]);
    expect(ranked.truncated).toBe(true);
    expect(ranked.total).toBe(3);
  });
});

describe("buildFleetReportPdf", () => {
  it("builds a PDF for equity holdings", async () => {
    const result = await buildFleetReportPdf({
      rows: [
        sampleRow(),
        sampleRow({
          id: "2",
          symbol: "MSFT",
          marketValue: 900,
          unrealizedPnl: -50,
        }),
      ],
      totalAum: 3000,
      locale: "en",
      labels,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.filename).toMatch(/^holdings-.*\.pdf$/);
    expect(result.build.byteLength).toBeGreaterThan(500);
    expect(result.meta.kind).toBe("fleet");
  });

  it("rejects empty rows", async () => {
    const result = await buildFleetReportPdf({
      rows: [],
      locale: "en",
      labels,
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("empty_rows");
  });
});
