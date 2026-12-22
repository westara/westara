import { describe, expect, it } from "vitest";
import {
  isXlsxBuffer,
  isXlsxFilename,
  validateImportFile,
} from "@/lib/captain/import/import-validation";
import { encodeWestaraImportDocument } from "@/lib/captain/import/westara-import-document-shared";
import {
  LOGBOOK_EXPORT_SCHEMA,
  LOGBOOK_EXPORT_VERSION,
} from "@/lib/captain/reports/logbook-export-shared";

describe("import validation", () => {
  it("rejects xlsx even when zip magic is present", () => {
    const buffer = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]).buffer;
    expect(isXlsxFilename("fleet.xlsx")).toBe(true);
    expect(isXlsxBuffer(buffer)).toBe(true);
    expect(validateImportFile("fleet.xlsx", buffer)).toEqual({
      ok: false,
      errorKey: "invalidXlsx",
    });
  });

  it("rejects spreadsheet binaries renamed as .csv", () => {
    const buffer = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]).buffer;
    expect(validateImportFile("fake.csv", buffer)).toEqual({
      ok: false,
      errorKey: "invalidXlsx",
    });
  });

  it("accepts csv with text content", () => {
    const buffer = new TextEncoder().encode(
      "Date,Type,Symbol\n2026-01-01,Buy,AAPL",
    ).buffer;
    expect(validateImportFile("depot.csv", buffer)).toEqual({ ok: true });
  });

  it("accepts multi-sheet import json", () => {
    const buffer = encodeWestaraImportDocument({
      Accounts: [],
      Transactions: [],
    });
    expect(validateImportFile("westara-import.json", buffer)).toEqual({
      ok: true,
    });
  });

  it("accepts logbook export restore json", () => {
    const doc = {
      schema: LOGBOOK_EXPORT_SCHEMA,
      version: LOGBOOK_EXPORT_VERSION,
      exportedAt: "2026-08-05T00:00:00.000Z",
      scope: "all",
      baseCurrency: "EUR",
      formatNote: "test",
      accounts: [{ name: "Brokerage" }],
      transactions: [
        {
          id: "tx-1",
          transactionDate: "2026-01-15",
          accountName: "Brokerage",
          symbol: "AAPL",
          name: "Apple",
          transactionType: "buy",
          quantity: 1,
          price: 100,
          amount: 100,
          amountEur: 90,
          fxRate: 0.9,
          fee: 0,
          tax: 0,
          currency: "USD",
          exchange: "NASDAQ",
          notes: null,
        },
      ],
    };
    const buffer = new TextEncoder().encode(`${JSON.stringify(doc)}\n`).buffer;
    expect(validateImportFile("logbook-backup.json", buffer)).toEqual({
      ok: true,
    });
  });

  it("rejects random non-empty json", () => {
    const buffer = new TextEncoder().encode('{"foo":1}\n').buffer;
    expect(validateImportFile("notes.json", buffer)).toEqual({
      ok: false,
      errorKey: "invalidJson",
    });
  });

  it("rejects empty json with jsonEmpty key", () => {
    const buffer = new ArrayBuffer(0);
    expect(validateImportFile("empty.json", buffer)).toEqual({
      ok: false,
      errorKey: "jsonEmpty",
    });
  });

  it("rejects unknown extensions", () => {
    const buffer = new TextEncoder().encode("hello").buffer;
    const result = validateImportFile("notes.txt", buffer);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errorKey).toBe("unsupportedFormats");
    }
  });
});
