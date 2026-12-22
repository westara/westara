import { describe, expect, it } from "vitest";

import {
  buildImportHashFields,
  importCellString,
  mapTransactionType,
  parseExcelDate,
  pickImportRowValue,
  transactionImportHash,
} from "@/lib/captain/import/import-parser-shared";

describe("import-parser-shared", () => {
  it("parses ISO and EU dates", () => {
    expect(parseExcelDate("2026-03-15")).toBe("2026-03-15");
    expect(parseExcelDate("15.03.2026")).toBe("2026-03-15");
    expect(parseExcelDate("15/3/2026")).toBe("2026-03-15");
  });

  it("maps EN and DE transaction type labels", () => {
    expect(mapTransactionType("Kauf")).toBe("buy");
    expect(mapTransactionType("Verkauf")).toBe("sell");
    expect(mapTransactionType("Dividende")).toBe("dividend");
    expect(mapTransactionType("Einzahlung")).toBe("transfer_in");
    expect(mapTransactionType("Auszahlung")).toBe("transfer_out");
    expect(mapTransactionType("Aktiensplit")).toBe("stock_split");
  });

  it("builds stable dedup hashes", () => {
    const hash = transactionImportHash({
      date: "2026-01-15",
      account: "Brokerage",
      symbol: "MSTR",
      type: "buy",
      qty: 100,
      price: 300,
    });
    expect(hash).toHaveLength(64);
    expect(
      transactionImportHash({
        date: "2026-01-15",
        account: "Brokerage",
        symbol: "MSTR",
        type: "buy",
        qty: 100,
        price: 300,
      }),
    ).toBe(hash);
  });

  it("keeps the same broker fill as two hashes on two accounts", () => {
    const fields = {
      date: "2025-08-11",
      symbol: "MSTR",
      type: "sell",
      qty: 3.586833,
      price: 418.01,
      externalRef: "etoro:pos:1000000001:close",
    };
    expect(
      buildImportHashFields({ ...fields, account: "account-a" }).importHash,
    ).not.toBe(
      buildImportHashFields({ ...fields, account: "account-b" }).importHash,
    );
  });

  it("adds legacy hash only when externalRef is present", () => {
    const fields = buildImportHashFields({
      date: "2026-01-15",
      account: "Brokerage",
      symbol: "AAPL",
      type: "buy",
      qty: 10,
      price: 150,
      externalRef: "pos-1",
    });
    expect(fields.importHashLegacy).toBeTruthy();
    expect(fields.importHashLegacy).not.toBe(fields.importHash);
    expect(fields.externalRef).toBe("pos-1");
  });

  it("picks columns case-insensitively", () => {
    const row = { Symbol: "AAPL", quantity: 5 };
    expect(pickImportRowValue(row, ["symbol", "Ticker"])).toBe("AAPL");
    expect(importCellString("  hi  ")).toBe("hi");
    expect(importCellString("   ")).toBeUndefined();
  });
});
