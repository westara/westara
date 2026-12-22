import { describe, expect, it } from "vitest";

import {
  buildBulkIdentifierPatch,
  bulkIdentifierChangesAccount,
  bulkIdentifierChangesTicker,
  summarizeFieldValues,
} from "@/lib/captain/reports/logbook-bulk-identifiers-shared";
import type { LogbookRow } from "@/lib/captain/reports/logbook-shared";

function sampleRow(overrides: Partial<LogbookRow> = {}): LogbookRow {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    transactionDate: "2024-06-01",
    transactionType: "buy",
    symbol: "OLD",
    name: "Old Name",
    quantity: 1,
    price: 10,
    amountEur: 10,
    fee: 0,
    tax: 0,
    currency: "EUR",
    accountId: "00000000-0000-4000-8000-000000000010",
    accountName: "Brokerage",
    accountColor: null,
    exchange: "XETRA",
    notes: null,
    ...overrides,
  };
}

describe("summarizeFieldValues", () => {
  it("returns single ticker value", () => {
    expect(summarizeFieldValues([sampleRow()], "symbol")).toBe("OLD");
  });

  it("summarizes account names", () => {
    expect(summarizeFieldValues([sampleRow()], "accountId")).toBe("Brokerage");
  });

  it("returns mixed label for multiple tickers", () => {
    expect(
      summarizeFieldValues(
        [sampleRow(), sampleRow({ id: "2", symbol: "NEW" })],
        "symbol",
      ),
    ).toBe("mixed:2");
  });
});

describe("buildBulkIdentifierPatch", () => {
  it("requires at least one apply toggle", () => {
    const result = buildBulkIdentifierPatch({
      applySymbol: false,
      applyName: false,
      applyExchange: false,
      applyAccount: false,
      symbol: "",
      name: "",
      exchange: "",
      accountId: "",
    });
    expect(result.ok).toBe(false);
  });

  it("builds symbol-only patch", () => {
    const result = buildBulkIdentifierPatch({
      applySymbol: true,
      applyName: false,
      applyExchange: false,
      applyAccount: false,
      symbol: "aapl",
      name: "",
      exchange: "",
      accountId: "",
    });
    expect(result).toEqual({
      ok: true,
      fields: ["symbol"],
      patch: { symbol: "AAPL" },
    });
  });

  it("clears name when apply name with empty input", () => {
    const result = buildBulkIdentifierPatch({
      applySymbol: false,
      applyName: true,
      applyExchange: false,
      applyAccount: false,
      symbol: "",
      name: "",
      exchange: "",
      accountId: "",
    });
    expect(result).toEqual({
      ok: true,
      fields: ["name"],
      patch: { name: null },
    });
  });

  it("builds account-only patch", () => {
    const result = buildBulkIdentifierPatch({
      applySymbol: false,
      applyName: false,
      applyExchange: false,
      applyAccount: true,
      symbol: "",
      name: "",
      exchange: "",
      accountId: "00000000-0000-4000-8000-000000000099",
    });
    expect(result).toEqual({
      ok: true,
      fields: ["accountId"],
      patch: { accountId: "00000000-0000-4000-8000-000000000099" },
    });
  });
});

describe("bulkIdentifierChangesTicker", () => {
  it("detects ticker changes", () => {
    expect(
      bulkIdentifierChangesTicker(["symbol"], { symbol: "AAPL" }, [
        sampleRow({ symbol: "OLD" }),
      ]),
    ).toBe(true);
  });

  it("returns false when ticker unchanged", () => {
    expect(
      bulkIdentifierChangesTicker(["name"], { name: "Apple" }, [
        sampleRow({ symbol: "OLD" }),
      ]),
    ).toBe(false);
  });
});

describe("bulkIdentifierChangesAccount", () => {
  it("detects account changes", () => {
    expect(
      bulkIdentifierChangesAccount(
        ["accountId"],
        { accountId: "00000000-0000-4000-8000-000000000099" },
        [sampleRow()],
      ),
    ).toBe(true);
  });
});
