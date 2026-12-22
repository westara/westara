import { describe, expect, it } from "vitest";

import type { ParsedTransaction } from "@/lib/captain/core/types";
import {
  buildTransactionDedupSets,
  countTransactionDuplicates,
  economicMatchKeyForParsedTx,
  simulateTransactionDedup,
} from "@/lib/captain/import/import-dedup-shared";
import {
  addEconomicMatchRow,
  createEconomicMatchIndex,
  logbookEconomicMatchKey,
  resolveEconomicMatchAmount,
} from "@/lib/captain/logbook/logbook-soft-match-shared";

function tx(
  row: number,
  hash: string,
  overrides: Partial<ParsedTransaction> = {},
): ParsedTransaction {
  return {
    accountName: "Brokerage",
    symbol: "AAPL",
    transactionType: "buy",
    quantity: 10,
    amount: 1500,
    currency: "EUR",
    fxRate: 1,
    amountEur: 1500,
    transactionDate: "2026-01-15",
    importHash: hash,
    row,
    ...overrides,
  };
}

describe("import dedup shared", () => {
  it("marks later workbook rows with the same fingerprint as duplicates", () => {
    const dedup = buildTransactionDedupSets([
      tx(5, "hash-a"),
      tx(8, "hash-a"),
      tx(9, "hash-b"),
    ]);
    expect(dedup.workbookDuplicateRows).toEqual(new Set([8]));
    expect(dedup.existingDuplicateRows.size).toBe(0);
  });

  it("flags rows that already exist via import hash", () => {
    const dedup = buildTransactionDedupSets(
      [tx(3, "hash-existing"), tx(4, "hash-new")],
      new Set(["hash-existing"]),
    );
    expect(dedup.existingDuplicateRows).toEqual(new Set([3]));
  });

  it("hard-skips when economic key matches logbook (symbol ignored)", () => {
    const importRow = tx(1, "new-hash-different-symbol", {
      symbol: "US0378331005",
      accountName: "Volksbank Depot",
      transactionDate: "2026-01-15",
      transactionType: "buy",
      quantity: 10,
      amount: 1500,
      price: 150,
      currency: "EUR",
    });
    const econKey = economicMatchKeyForParsedTx(importRow);
    // Same trade in logbook under a different ticker.
    expect(econKey).toBe(
      logbookEconomicMatchKey({
        date: "2026-01-15",
        accountKey: "Volksbank Depot",
        type: "buy",
        qty: 10,
        amount: 1500,
        currency: "EUR",
      }),
    );

    const dedup = buildTransactionDedupSets([importRow], new Set(), {
      existingEconomicKeyCounts: new Map([[econKey, 1]]),
    });
    expect(dedup.existingDuplicateRows).toEqual(new Set([1]));
    expect(dedup.manualPossibleDuplicateRows.size).toBe(0);
  });

  it("consumes economic multiset one-for-one", () => {
    const a = tx(1, "h1", { symbol: "AAA", amount: 100, quantity: 1 });
    const b = tx(2, "h2", { symbol: "BBB", amount: 100, quantity: 1 });
    const key = economicMatchKeyForParsedTx(a);
    expect(economicMatchKeyForParsedTx(b)).toBe(key);

    const dedup = buildTransactionDedupSets([a, b], new Set(), {
      existingEconomicKeyCounts: new Map([[key, 1]]),
    });
    // Only one logbook slot → first row skips, second is importable.
    expect(dedup.existingDuplicateRows).toEqual(new Set([1]));
    expect(dedup.existingDuplicateRows.has(2)).toBe(false);
  });

  it("hard-skips on external ref match without symbol", () => {
    const importRow = tx(1, "hash-new", {
      symbol: "RENAMED",
      accountName: "Brokerage",
      externalRef: "ORD-99",
    });
    const dedup = buildTransactionDedupSets([importRow], new Set(), {
      existingExternalRefs: new Set(["brokerage|ord-99"]),
    });
    expect(dedup.existingDuplicateRows).toEqual(new Set([1]));
  });

  it("marks later workbook rows with the same external ref as duplicates", () => {
    const dedup = buildTransactionDedupSets([
      tx(1, "h1", { externalRef: "ORD-1", symbol: "A" }),
      tx(2, "h2", { externalRef: "ORD-1", symbol: "B" }),
    ]);
    expect(dedup.workbookDuplicateRows).toEqual(new Set([2]));
  });

  it("simulates persist-layer skip behavior", () => {
    const rows = [tx(1, "a"), tx(2, "a"), tx(3, "b")];
    const first = simulateTransactionDedup(rows);
    expect(first).toEqual({ inserted: 2, skipped: 1 });

    const replay = simulateTransactionDedup(rows, new Set(["a", "b"]));
    expect(replay).toEqual({ inserted: 0, skipped: 3 });
  });

  it("summarizes importable transaction count", () => {
    const summary = countTransactionDuplicates(
      [tx(1, "a"), tx(2, "a"), tx(3, "fleet")],
      new Set(["fleet"]),
    );
    expect(summary).toEqual({
      workbook: 1,
      existing: 1,
      manual: 0,
      importable: 1,
    });
  });

  it("flags soft matches against manual logbook rows without auto-skip", () => {
    const rows = [
      tx(1, "new-a", {
        transactionDate: "2026-01-15",
        accountName: "Brokerage",
        symbol: "AAPL",
        transactionType: "buy",
        quantity: 10,
        price: 150,
      }),
    ];
    const softKey = "2026-01-15|brokerage|AAPL|buy|10|150";
    const summary = countTransactionDuplicates(rows, new Set(), {
      manualSoftMatchKeys: new Set([softKey]),
    });
    expect(summary.manual).toBe(1);
    expect(summary.importable).toBe(1);
  });

  it("resolveEconomicMatchAmount falls back to qty × price", () => {
    expect(resolveEconomicMatchAmount({ amount: 0, qty: 10, price: 15 })).toBe(
      150,
    );
  });

  it("hard-skips settlement vs gross notional on the same economic slot", () => {
    // Older logbook: gross qty×price; bank CSV: settlement with fees.
    const logbookNotional = logbookEconomicMatchKey({
      date: "2025-11-11",
      accountKey: "VR Port NB",
      type: "buy",
      qty: 5000,
      amount: 10_000,
      currency: "EUR",
    });
    const importRow = tx(1, "new-settlement-hash", {
      accountName: "Volksbank Depot",
      transactionDate: "2025-11-11",
      transactionType: "buy",
      quantity: 5000,
      amount: -10_050.5,
      price: 2,
      currency: "EUR",
      symbol: "A0DNH7",
    });
    const dedup = buildTransactionDedupSets([importRow], new Set(), {
      existingEconomicKeyCounts: new Map([[logbookNotional, 1]]),
      accountAliases: ["VR Port NB", "VR Port MB"],
    });
    expect(dedup.existingDuplicateRows).toEqual(new Set([1]));
  });

  it("does not skip a second depot on a bare broker ref", () => {
    const importRow = tx(1, "new-hash", {
      accountName: "eToro Test",
      externalRef: "etoro:pos:1000000001:close",
      symbol: "MSTR",
    });
    const dedup = buildTransactionDedupSets([importRow], new Set(), {
      existingExternalRefsBare: new Set(["etoro:pos:1000000001:close"]),
      existingExternalRefs: new Set([
        "nb · vr portfolio|etoro:pos:1000000001:close",
      ]),
      accountAliases: ["MB · VR Portfolio", "eToro Test"],
    });
    expect(dedup.existingDuplicateRows.size).toBe(0);
  });

  it("still skips the same depot via account-scoped external ref", () => {
    const importRow = tx(1, "new-hash", {
      accountName: "eToro Test",
      externalRef: "etoro:pos:1000000001:close",
      symbol: "MSTR",
    });
    const dedup = buildTransactionDedupSets([importRow], new Set(), {
      existingExternalRefs: new Set(["etoro test|etoro:pos:1000000001:close"]),
    });
    expect(dedup.existingDuplicateRows).toEqual(new Set([1]));
  });

  it("consumes settlement and notional as one slot (no double skip)", () => {
    const settlement = logbookEconomicMatchKey({
      date: "2025-11-11",
      accountKey: "VR Port NB",
      type: "buy",
      qty: 5000,
      amount: 10_050.5,
      currency: "EUR",
    });
    const notional = logbookEconomicMatchKey({
      date: "2025-11-11",
      accountKey: "VR Port NB",
      type: "buy",
      qty: 5000,
      amount: 10_000,
      currency: "EUR",
    });
    // Slot index registers both keys for one DB row via count-map conversion
    // would be two slots — use economicMatchIndex path via simulate.
    const first = tx(1, "h1", {
      accountName: "VR Port NB",
      transactionDate: "2025-11-11",
      transactionType: "buy",
      quantity: 5000,
      amount: -10_050.5,
      price: 2,
      currency: "EUR",
    });
    const second = tx(2, "h2", {
      accountName: "VR Port NB",
      transactionDate: "2025-11-11",
      transactionType: "buy",
      quantity: 5000,
      amount: -10_050.5,
      price: 2,
      currency: "EUR",
    });
    // With index built from one row with both keys, only one skip.
    const index = createEconomicMatchIndex();
    addEconomicMatchRow(index, [settlement, notional]);
    const result = simulateTransactionDedup([first, second], new Set(), {
      economicMatchIndex: index,
    });
    expect(result).toEqual({ inserted: 1, skipped: 1 });
  });
});
