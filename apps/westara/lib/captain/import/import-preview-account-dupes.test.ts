import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { ParsedTransaction } from "@/lib/captain/core/types";
import { buildImportHashFields } from "@/lib/captain/import/import-parser-shared";
import { duplicateAccountIdsByTransactionRow } from "@/lib/captain/import/import-preview-account-dupes";

function trade(row: number): ParsedTransaction {
  return {
    accountName: "Volksbank Depot",
    symbol: "AAPL",
    transactionType: "buy",
    quantity: 2,
    price: 10,
    amount: 20,
    currency: "EUR",
    fxRate: 1,
    amountEur: 20,
    transactionDate: "2026-01-15",
    externalRef: "ord-1",
    importHash: "file-hash",
    row,
  };
}

const accounts = [
  { id: "mb", name: "VR Port MB" },
  { id: "nb", name: "VR Port NB" },
];

describe("duplicateAccountIdsByTransactionRow", () => {
  it("marks a trade only on the depot whose hash already exists", () => {
    const fields = buildImportHashFields({
      date: "2026-01-15",
      account: "VR Port MB",
      symbol: "AAPL",
      type: "buy",
      qty: 2,
      price: 10,
      externalRef: "ord-1",
    });
    const byRow = duplicateAccountIdsByTransactionRow([trade(2)], accounts, {
      existingTransactionHashes: new Set([fields.importHash]),
    });
    expect(byRow.get(2)).toEqual(["mb"]);
  });

  it("treats a second identical row in the same file as a duplicate on every depot", () => {
    const byRow = duplicateAccountIdsByTransactionRow(
      [trade(2), trade(3)],
      accounts,
      { existingTransactionHashes: new Set() },
    );
    expect(byRow.get(2)).toEqual([]);
    expect(byRow.get(3)).toEqual(["mb", "nb"]);
  });

  it("reads the hash set the preview loader actually provides", () => {
    // Synthetic re-import without an order ref: only the stored hash can
    // identify it (no economic slots loaded). Persist skips it on MB.
    const tx: ParsedTransaction = { ...trade(2), externalRef: undefined };
    const stored = buildImportHashFields({
      date: "2026-01-15",
      account: "VR Port MB",
      symbol: "AAPL",
      type: "buy",
      qty: 2,
      price: 10,
    });
    // Same shape as ImportPreviewDedupOptions from loadImportPreviewDedupOptions.
    const dedup = {
      existingTransactionHashes: new Set([stored.importHash]),
      existingEconomicKeyCounts: new Map<string, number>(),
      existingExternalRefs: new Set<string>(),
    };
    const byRow = duplicateAccountIdsByTransactionRow([tx], accounts, dedup);
    expect(byRow.get(2)).toEqual(["mb"]);
  });

  it("hashes with the remapped ticker, the same as persist stores", () => {
    // File carries a synthetic bank ISIN; persist remaps it to the captain
    // ticker via holdings refs and stores the hash under that ticker.
    const isin = "DE000SYN0001";
    const tx: ParsedTransaction = {
      ...trade(2),
      symbol: isin,
      isin,
      externalRef: undefined,
    };
    const stored = buildImportHashFields({
      date: "2026-01-15",
      account: "VR Port NB",
      symbol: "SYNA",
      type: "buy",
      qty: 2,
      price: 10,
    });
    const byRow = duplicateAccountIdsByTransactionRow(
      [tx],
      accounts,
      { existingTransactionHashes: new Set([stored.importHash]) },
      [{ symbol: "SYNA", name: "Synthetic AG", accountName: "", isin }],
    );
    expect(byRow.get(2)).toEqual(["nb"]);
  });
});
