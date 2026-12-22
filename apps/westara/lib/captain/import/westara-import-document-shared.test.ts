import { describe, expect, it } from "vitest";

import {
  decodeWestaraImportDocument,
  encodeWestaraImportDocument,
  isWestaraImportDocument,
  LEGACY_WESTARA_IMPORT_SCHEMA,
  WESTARA_IMPORT_SCHEMA,
  westaraImportFileFromBuffer,
} from "@/lib/captain/import/westara-import-document-shared";

describe("westara-import-document-shared", () => {
  it("encodes and decodes multi-sheet documents", () => {
    const buffer = encodeWestaraImportDocument({
      Accounts: [{ Name: "Brokerage" }],
      Transactions: [
        {
          Date: "2026-01-15",
          Account: "Brokerage",
          Symbol: "AAPL",
          Type: "Buy",
          Qty: 1,
        },
      ],
    });
    const doc = decodeWestaraImportDocument(buffer);
    expect(doc?.schema).toBe(WESTARA_IMPORT_SCHEMA);
    expect(doc?.version).toBe(1);
    expect(doc?.sheets.Accounts).toHaveLength(1);
    expect(doc?.sheets.Transactions).toHaveLength(1);
    expect(isWestaraImportDocument(buffer)).toBe(true);
  });

  it("accepts legacy schema id on decode", () => {
    const legacy = {
      schema: LEGACY_WESTARA_IMPORT_SCHEMA,
      version: 1,
      sheets: { Transactions: [{ Date: "2026-01-01", Type: "Buy" }] },
    };
    const buffer = new TextEncoder().encode(
      `${JSON.stringify(legacy)}\n`,
    ).buffer;
    const doc = decodeWestaraImportDocument(buffer);
    expect(doc?.schema).toBe(LEGACY_WESTARA_IMPORT_SCHEMA);
    expect(doc?.sheets.Transactions).toHaveLength(1);
  });

  it("rejects random json", () => {
    const buffer = new TextEncoder().encode('{"foo":1}\n').buffer;
    expect(decodeWestaraImportDocument(buffer)).toBeNull();
    expect(isWestaraImportDocument(buffer)).toBe(false);
  });

  it("round-trips depot identity and omits it when unknown", () => {
    const source = {
      depotNumber: "12340042",
      holder: "Max Beispiel",
      ibanLast4: "0042",
      periodFrom: "2025-11-22",
      periodTo: "2026-07-06",
    };
    const withSource = encodeWestaraImportDocument(
      { Transactions: [] },
      source,
    );
    expect(decodeWestaraImportDocument(withSource)?.source).toEqual(source);

    const plain = encodeWestaraImportDocument({ Transactions: [] });
    const text = new TextDecoder().decode(plain);
    expect(JSON.parse(text).source).toBeUndefined();
  });

  it("names converted files with westara-import suffix", () => {
    const buffer = encodeWestaraImportDocument({ Accounts: [] });
    const file = westaraImportFileFromBuffer(buffer, "depot.csv");
    expect(file.name).toBe("depot-westara-import.json");
    expect(file.type).toBe("application/json");
  });
});
