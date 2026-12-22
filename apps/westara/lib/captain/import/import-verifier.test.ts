import { describe, expect, it } from "vitest";
import type { ParsedTransaction } from "@/lib/captain/core/types";
import { parseWorkbook } from "@/lib/captain/import/import-parser";
import {
  assertImportVerification,
  simulateTransactionDedup,
  verifyWorkbookBuffer,
} from "@/lib/captain/import/import-verifier";
import {
  buildWestaraImportTemplate,
  isValidWestaraImportBuffer,
  TEMPLATE_AUM_EUR,
  TEMPLATE_HOLDINGS_COUNT,
  TEMPLATE_TRANSACTIONS_COUNT,
} from "@/lib/captain/import/seed-workbook";

describe("import-verifier", () => {
  it("passes Captain template workbook", () => {
    const buffer = buildWestaraImportTemplate();
    expect(isValidWestaraImportBuffer(buffer)).toBe(true);

    const result = assertImportVerification(verifyWorkbookBuffer(buffer));

    expect(result.totalAum).toBeCloseTo(TEMPLATE_AUM_EUR, 2);
    expect(result.transactionCount).toBe(TEMPLATE_TRANSACTIONS_COUNT);
    expect(result.uniqueTransactionHashes).toBe(TEMPLATE_TRANSACTIONS_COUNT);
    expect(result.preview.holdings).toBe(TEMPLATE_HOLDINGS_COUNT);
    expect(result.preview.budgetEntries).toBeGreaterThanOrEqual(1);
    expect(result.preview.aumSnapshots).toBeGreaterThanOrEqual(1);
    expect(
      result.accountsFound.some((n) => n.toLowerCase().includes("brokerage")),
    ).toBe(true);
  });

  it("dedup skips identical transaction hashes on re-import", () => {
    const parsed = parseWorkbook(buildWestaraImportTemplate());
    const first = simulateTransactionDedup(parsed.transactions);
    expect(first.inserted).toBe(parsed.transactions.length);
    expect(first.skipped).toBe(0);

    const existing = new Set(parsed.transactions.map((t) => t.importHash));
    const second = simulateTransactionDedup(parsed.transactions, existing);
    expect(second.inserted).toBe(0);
    expect(second.skipped).toBe(parsed.transactions.length);

    const duped: ParsedTransaction[] = [
      ...parsed.transactions,
      { ...parsed.transactions[0] },
    ];
    const mixed = simulateTransactionDedup(duped);
    expect(mixed.inserted).toBe(parsed.transactions.length);
    expect(mixed.skipped).toBe(1);
  });
});
