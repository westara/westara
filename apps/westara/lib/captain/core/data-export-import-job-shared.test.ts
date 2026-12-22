import { describe, expect, it } from "vitest";

import { toExportedImportJob } from "@/lib/captain/core/data-export-import-job-shared";

describe("toExportedImportJob", () => {
  it("keeps status and numeric counts and drops cell detail", () => {
    const startedAt = new Date("2026-03-01T10:00:00.000Z");
    const completedAt = new Date("2026-03-01T10:02:00.000Z");
    const exported = toExportedImportJob({
      id: "job-1",
      filename: "books.xlsx",
      status: "completed",
      rowsTotal: 40,
      rowsImported: 36,
      startedAt,
      completedAt,
      errors: {
        message: "row 4 ticker AAPL failed",
        preview: {
          accounts: 2,
          holdings: 5,
          transactions: 20,
          closedPositions: 1,
          dividends: 3,
          budgetEntries: 4,
          aumSnapshots: 1,
          momentumSignals: 0,
          fileName: "books.xlsx",
          sheetNames: ["Transactions"],
          warnings: ["Unknown ticker AAPL on row 4"],
          errors: [{ row: 4, message: "bad cell", field: "ticker" }],
          rowManifest: [
            {
              sheet: "transactions",
              row: 4,
              summary: "AAPL buy 10",
              ticker: "AAPL",
              securityName: "Apple",
            },
          ],
          summary: { blocking: 1, warnings: 2, info: 0, health: "blocked" },
        },
        persist: {
          counts: {
            accounts: 2,
            holdings: 5,
            transactions: 18,
            transactionsSkipped: 2,
            rowsSkippedUnknownAccount: 1,
          },
          errors: [{ message: "skipped AAPL" }],
          message: "Imported with skips",
        },
      },
    });

    expect(exported).toEqual({
      id: "job-1",
      filename: "books.xlsx",
      status: "completed",
      rowsTotal: 40,
      rowsImported: 36,
      startedAt,
      completedAt,
      counts: {
        accounts: 2,
        holdings: 5,
        transactions: 18,
        transactionsSkipped: 2,
        rowsSkippedUnknownAccount: 1,
        closedPositions: 1,
        dividends: 3,
        budgetEntries: 4,
        aumSnapshots: 1,
        momentumSignals: 0,
        summaryBlocking: 1,
        summaryWarnings: 2,
        summaryInfo: 0,
      },
    });

    const packed = JSON.stringify(exported);
    expect(packed).not.toContain("rowManifest");
    expect(packed).not.toContain("AAPL");
    expect(packed).not.toContain("Apple");
    expect(packed).not.toContain("bad cell");
    expect(packed).not.toContain("Unknown ticker");
    expect(Object.keys(exported).sort()).toEqual([
      "completedAt",
      "counts",
      "filename",
      "id",
      "rowsImported",
      "rowsTotal",
      "startedAt",
      "status",
    ]);
  });

  it("returns empty counts when the payload is not an object", () => {
    expect(
      toExportedImportJob({
        id: "job-2",
        filename: "empty.csv",
        status: "failed",
        rowsTotal: 0,
        rowsImported: 0,
        startedAt: null,
        completedAt: null,
        errors: ["plain error text with ISIN DE0000000000"],
      }).counts,
    ).toEqual({});
  });
});
