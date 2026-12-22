import { describe, expect, it } from "vitest";
import {
  buildDividendsReportPdf,
  type DividendsReportPdfLabels,
} from "@/lib/captain/reports/dividends-report-pdf";
import type { DividendRow } from "@/lib/captain/reports/dividends-shared";

const labels: DividendsReportPdfLabels = {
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
  title: "Dividends",
  heroLabel: "Net dividends",
  gross: "Gross",
  withholding: "Withholding",
  taxRate: "Tax rate",
  payers: "Payers",
  topPayers: "Top payers",
  detailTitle: "Payments",
  colDate: "Date",
  colSymbol: "Symbol",
  colAccount: "Account",
  colGross: "Gross",
  colTax: "Tax",
  colNet: "Net",
};

const row: DividendRow = {
  id: "1",
  symbol: "AAPL",
  name: "Apple",
  accountId: "a",
  accountName: "IBKR",
  accountColor: null,
  paymentDate: "2025-03-15",
  amount: 100,
  currency: "EUR",
  amountEur: 100,
  withholdingTax: 15,
  netEur: 85,
  notes: null,
  source: "logbook",
};

describe("buildDividendsReportPdf", () => {
  it("builds a PDF for dividend rows", async () => {
    const result = await buildDividendsReportPdf({
      rows: [
        row,
        { ...row, id: "2", symbol: "MSFT", paymentDate: "2025-06-01" },
      ],
      year: 2025,
      locale: "en",
      labels,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.build.filename).toBe("dividends-2025.pdf");
    expect(result.meta.kind).toBe("dividends");
    const header = new Uint8Array(
      await result.build.blob.slice(0, 5).arrayBuffer(),
    );
    expect(String.fromCharCode(...header)).toBe("%PDF-");
  });

  it("returns empty_rows for no data", async () => {
    const result = await buildDividendsReportPdf({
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
