/**
 * Import regression — validates multi-sheet import parse output.
 */

import type {
  ImportValidationError,
  ParsedWorkbook,
} from "@/lib/captain/core/types";
import { simulateTransactionDedup } from "@/lib/captain/import/import-dedup-shared";
import {
  parseWorkbook,
  toImportPreview,
  transactionImportHash,
} from "@/lib/captain/import/import-parser";
import {
  buildWestaraImportTemplate,
  isValidWestaraImportBuffer,
  TEMPLATE_ACCOUNT_NAMES,
  TEMPLATE_AUM_EUR,
  TEMPLATE_HOLDINGS_COUNT,
  TEMPLATE_TRANSACTIONS_COUNT,
} from "@/lib/captain/import/seed-workbook";

export const AUM_TOLERANCE_EUR = 0.01;
export const TRANSACTION_COUNT_TOLERANCE = 0;

export type ImportVerifierOptions = {
  expectedAum?: number;
  expectedAccounts?: readonly string[];
  expectedTransactions?: number;
  transactionTolerance?: number;
  expectedHoldings?: number;
  minClosed?: number;
  minDividends?: number;
  minBudget?: number;
  minAumSnapshots?: number;
};

export type ImportVerifierResult = {
  ok: boolean;
  parsed: ParsedWorkbook;
  preview: ReturnType<typeof toImportPreview>;
  totalAum: number;
  holdingsAum: number;
  accountsFound: string[];
  transactionCount: number;
  uniqueTransactionHashes: number;
  dedupSimulation: {
    inserted: number;
    skipped: number;
  };
  failures: string[];
  warnings: string[];
};

function normalizeAccountKey(name: string) {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function accountMatches(expected: string, actual: string) {
  const e = normalizeAccountKey(expected);
  const a = normalizeAccountKey(actual);
  return a === e || a.includes(e) || e.includes(a);
}

function resolveTotalAum(parsed: ParsedWorkbook): number {
  if (parsed.aumSnapshots.length > 0) {
    const sorted = [...parsed.aumSnapshots].sort((a, b) =>
      a.snapshotDate.localeCompare(b.snapshotDate),
    );
    return sorted.at(-1)?.totalAum ?? 0;
  }
  return parsed.holdings.reduce((s, h) => s + (h.marketValue ?? 0), 0);
}

export { simulateTransactionDedup } from "@/lib/captain/import/import-dedup-shared";

export function verifyParsedWorkbook(
  parsed: ParsedWorkbook,
  options: ImportVerifierOptions = {},
): ImportVerifierResult {
  const {
    expectedAum = TEMPLATE_AUM_EUR,
    expectedAccounts = TEMPLATE_ACCOUNT_NAMES,
    expectedTransactions = TEMPLATE_TRANSACTIONS_COUNT,
    transactionTolerance = TRANSACTION_COUNT_TOLERANCE,
    expectedHoldings = TEMPLATE_HOLDINGS_COUNT,
    minClosed = 0,
    minDividends = 0,
    minBudget = 1,
    minAumSnapshots = 1,
  } = options;

  const failures: string[] = [];
  const warnings = [...parsed.warnings];

  if (parsed.errors.length > 0) {
    failures.push(
      `Parser reported ${parsed.errors.length} validation error(s): ${formatErrors(parsed.errors.slice(0, 5))}`,
    );
  }

  const accountsFound = parsed.accounts.map((a) => a.name);
  for (const expected of expectedAccounts) {
    const found = accountsFound.some((name) => accountMatches(expected, name));
    if (!found) {
      failures.push(
        `Missing expected account "${expected}" (found: ${accountsFound.join(", ")})`,
      );
    }
  }

  if (accountsFound.length < expectedAccounts.length) {
    failures.push(
      `Expected at least ${expectedAccounts.length} accounts, got ${accountsFound.length}`,
    );
  }

  const totalAum = resolveTotalAum(parsed);
  const holdingsAum = parsed.holdings.reduce(
    (s, h) => s + (h.marketValue ?? 0),
    0,
  );

  if (Math.abs(totalAum - expectedAum) > AUM_TOLERANCE_EUR) {
    failures.push(
      `AUM €${totalAum.toFixed(2)} differs from target €${expectedAum.toFixed(2)} by more than €${AUM_TOLERANCE_EUR}`,
    );
  }

  if (parsed.holdings.length < expectedHoldings) {
    failures.push(
      `Expected ~${expectedHoldings} holdings, got ${parsed.holdings.length}`,
    );
  }

  const transactionCount = parsed.transactions.length;
  if (
    Math.abs(transactionCount - expectedTransactions) > transactionTolerance
  ) {
    failures.push(
      `Expected ~${expectedTransactions} transactions (±${transactionTolerance}), got ${transactionCount}`,
    );
  }

  const hashes = parsed.transactions.map((t) => t.importHash);
  const uniqueTransactionHashes = new Set(hashes).size;
  if (uniqueTransactionHashes !== transactionCount) {
    failures.push(
      `Transaction dedup: ${transactionCount - uniqueTransactionHashes} duplicate hash(es) in source file`,
    );
  }

  const dedupSimulation = simulateTransactionDedup(parsed.transactions);
  const replay = simulateTransactionDedup(parsed.transactions, new Set(hashes));
  if (replay.skipped !== transactionCount) {
    failures.push(
      `Dedup replay failed: expected ${transactionCount} skips on re-import, got ${replay.skipped}`,
    );
  }

  if (parsed.closedPositions.length < minClosed) {
    failures.push(
      `Expected ≥${minClosed} closed positions, got ${parsed.closedPositions.length}`,
    );
  }
  if (parsed.dividends.length < minDividends) {
    failures.push(
      `Expected ≥${minDividends} dividends, got ${parsed.dividends.length}`,
    );
  }
  if (parsed.budgetEntries.length < minBudget) {
    failures.push(
      `Expected ≥${minBudget} budget entries, got ${parsed.budgetEntries.length}`,
    );
  }
  if (parsed.aumSnapshots.length < minAumSnapshots) {
    failures.push(
      `Expected ≥${minAumSnapshots} AUM snapshots, got ${parsed.aumSnapshots.length}`,
    );
  }

  for (const tx of parsed.transactions.slice(0, 50)) {
    const recomputed = transactionImportHash({
      date: tx.transactionDate,
      account: tx.accountName,
      symbol: tx.symbol,
      type: tx.transactionType,
      qty: tx.quantity,
      price: tx.price,
      externalRef: tx.externalRef,
    });
    if (recomputed !== tx.importHash) {
      failures.push(
        `Transaction hash mismatch for ${tx.symbol} on ${tx.transactionDate}`,
      );
      break;
    }
  }

  const preview = toImportPreview(parsed);

  return {
    ok: failures.length === 0,
    parsed,
    preview,
    totalAum,
    holdingsAum,
    accountsFound,
    transactionCount,
    uniqueTransactionHashes,
    dedupSimulation,
    failures,
    warnings,
  };
}

export function verifyWorkbookBuffer(
  buffer: ArrayBuffer,
  options?: ImportVerifierOptions,
): ImportVerifierResult {
  const parsed = parseWorkbook(buffer);
  return verifyParsedWorkbook(parsed, options);
}

export function loadWorkbookBuffer(fileBuffer: ArrayBuffer | Uint8Array): {
  buffer: ArrayBuffer;
  source: "file" | "generated";
} {
  const arr =
    fileBuffer instanceof Uint8Array ? fileBuffer : new Uint8Array(fileBuffer);

  if (isValidWestaraImportBuffer(arr)) {
    const copy = arr.slice();
    return { buffer: copy.buffer, source: "file" };
  }

  return { buffer: buildWestaraImportTemplate(), source: "generated" };
}

export function assertImportVerification(
  result: ImportVerifierResult,
): ImportVerifierResult {
  if (!result.ok) {
    throw new Error(
      `Import verification failed:\n${result.failures.map((f) => `  • ${f}`).join("\n")}`,
    );
  }
  return result;
}

function formatErrors(errors: ImportValidationError[]) {
  return errors.map((e) => `${e.tab} row ${e.row}: ${e.message}`).join("; ");
}
