import { describe, expect, it } from "vitest";

import { logbookRowsToCsv } from "@/lib/captain/core/csv-export";
import {
  buildLogbookExportDocument,
  buildLogbookExportFilename,
  formatLogbookExportNumber,
  formatLogbookExportType,
  LOGBOOK_CSV_HEADERS,
  LOGBOOK_EXPORT_SCHEMA,
  shouldContinueLogbookExport,
  toLogbookCsvExportRow,
} from "@/lib/captain/reports/logbook-export-shared";

describe("logbook-export-shared", () => {
  it("maps transaction types to Title Case import labels", () => {
    expect(formatLogbookExportType("buy")).toBe("Buy");
    expect(formatLogbookExportType("transfer_in")).toBe("Transfer In");
    expect(formatLogbookExportType("opening_balance")).toBe("Opening Balance");
  });

  it("formats numbers without trailing zeros unless fixed money", () => {
    expect(formatLogbookExportNumber(1.5, 6)).toBe("1.5");
    expect(formatLogbookExportNumber(0.92, 6)).toBe("0.92");
    expect(formatLogbookExportNumber(1000, 2, { fixed: true })).toBe("1000.00");
  });

  it("builds backup vs matching filenames per format", () => {
    const day = new Date("2026-07-29T12:00:00.000Z");
    expect(buildLogbookExportFilename("all", "csv", day)).toBe(
      "westara-logbook-backup-2026-07-29.csv",
    );
    expect(buildLogbookExportFilename("matching", "json", day)).toBe(
      "westara-logbook-2026-07-29.json",
    );
  });

  it("builds versioned JSON export document", () => {
    const doc = buildLogbookExportDocument({
      scope: "all",
      baseCurrency: "EUR",
      rows: [
        {
          id: "tx-1",
          transactionDate: "2024-01-01",
          transactionType: "buy",
          symbol: "AAPL",
          name: "Apple",
          accountName: "Brokerage",
          quantity: 1,
          price: 100,
          amount: 100,
          amountEur: 100,
          fxRate: 1,
          fee: 0,
          tax: 0,
          currency: "EUR",
          exchange: null,
          notes: null,
        },
      ],
    });
    expect(doc.schema).toBe(LOGBOOK_EXPORT_SCHEMA);
    expect(doc.version).toBe(1);
    expect(doc.accounts).toEqual([{ name: "Brokerage" }]);
    expect(doc.transactions).toHaveLength(1);
  });

  it("stops pagination when complete or capped", () => {
    expect(
      shouldContinueLogbookExport({
        pagesFetched: 1,
        rowsCollected: 100,
        totalCount: 100,
        lastPageSize: 100,
        pageSize: 10_000,
      }),
    ).toBe(false);
    expect(
      shouldContinueLogbookExport({
        pagesFetched: 1,
        rowsCollected: 10_000,
        totalCount: 25_000,
        lastPageSize: 10_000,
        pageSize: 10_000,
      }),
    ).toBe(true);
  });

  it("exports reimport-stable headers and locked FX", () => {
    const csv = logbookRowsToCsv([
      toLogbookCsvExportRow({
        id: "tx-1",
        transactionDate: "2024-06-15",
        transactionType: "buy",
        symbol: "AAPL",
        name: "Apple Inc.",
        accountName: "Brokerage",
        quantity: 10,
        price: 150.25,
        amount: 1502.5,
        amountEur: 1382.3,
        fxRate: 0.92,
        fee: 1.5,
        tax: 0,
        currency: "USD",
        exchange: "NASDAQ",
        externalRef: "ORD-99",
        notes: 'say "hi"',
      }),
    ]);
    expect(csv.split("\n")[0]).toBe(LOGBOOK_CSV_HEADERS.join(","));
    expect(csv).toContain("Amount Base");
    expect(csv).toContain("FX Rate");
    expect(csv).toContain("External Ref");
    expect(csv).toContain("AAPL");
    expect(csv).toContain("0.92");
    expect(csv).toContain("1502.50");
    expect(csv).toContain("1382.30");
    expect(csv).toContain("ORD-99");
    expect(csv).toContain('"say ""hi"""');
  });
});
