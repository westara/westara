/**
 * Year-All search cursor. Non-search pages keep the 3-field cursor.
 * A search cursor binds the last *scanned* row to a short hash of the
 * normalized query so a reused cursor cannot page a different word.
 */

import { normalizeBudgetInboxSearchQuery } from "@/lib/captain/budget/budget-inbox-search-shared";
import {
  type BudgetTransactionListCursor,
  type BudgetTransactionRow,
  isBudgetTransactionStrictlyOlderThanCursor,
} from "@/lib/captain/budget/budget-transactions-shared";

/** Internal decrypt batch. Matches the year page size. */
export const BUDGET_TRANSACTION_SEARCH_BATCH = 500;

/** Stop a single request here and hand back a cursor. */
export const BUDGET_TRANSACTION_SEARCH_SCAN_CAP = 20_000;

type CursorRow = Pick<BudgetTransactionRow, "date" | "createdAt" | "id">;

export type BudgetTransactionSearchCursor = BudgetTransactionListCursor & {
  qHash: string;
};

/** FNV-1a 32-bit, 8 hex chars. Detects a changed query, not a secret. */
export function hashBudgetInboxSearchQuery(normalizedQuery: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalizedQuery.length; i++) {
    hash ^= normalizedQuery.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function encodeBudgetTransactionSearchCursor(
  row: CursorRow,
  normalizedQuery: string,
): string {
  const qHash = hashBudgetInboxSearchQuery(normalizedQuery);
  return `${row.date}\t${row.createdAt}\t${row.id}\t${qHash}`;
}

export function decodeBudgetTransactionSearchCursor(
  raw: string | null | undefined,
): BudgetTransactionSearchCursor | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const parts = trimmed.split("\t");
  if (parts.length !== 4) return null;
  const [date, createdAt, id, qHash] = parts;
  if (!date || !createdAt || !id || !qHash) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (!/^[0-9a-f]{8}$/.test(qHash)) return null;
  return { date, createdAt, id, qHash };
}

export type BudgetSearchCursorVerdict = "absent" | "match" | "mismatch";

/** Empty cursor starts at the newest row. Any other shape must match `q`. */
export function budgetTransactionSearchCursorQueryMatches(
  raw: string | null | undefined,
  normalizedQuery: string,
): BudgetSearchCursorVerdict {
  const trimmed = raw?.trim();
  if (!trimmed) return "absent";
  const decoded = decodeBudgetTransactionSearchCursor(trimmed);
  if (!decoded) return "mismatch";
  const expected = hashBudgetInboxSearchQuery(normalizedQuery);
  return decoded.qHash === expected ? "match" : "mismatch";
}

export type BudgetSearchScanResult<T> = {
  rows: T[];
  hasMore: boolean;
  nextCursor: string | null;
  scanned: number;
};

/**
 * Pure stand-in for the server scan: newest-first, stop at `limit` matches
 * or the scan cap, cursor on the last scanned row. `hasMore` means unscanned
 * rows remain (not "more matches exist").
 */
export function scanBudgetTransactionsForSearch<T extends CursorRow>(
  sortedDesc: readonly T[],
  input: {
    query: string;
    limit: number;
    cursor?: string | null;
    matches: (row: T) => boolean;
    scanCap?: number;
  },
): BudgetSearchScanResult<T> | { error: "cursor_mismatch" } {
  const normalizedQuery = normalizeBudgetInboxSearchQuery(input.query);
  const verdict = budgetTransactionSearchCursorQueryMatches(
    input.cursor,
    normalizedQuery,
  );
  if (verdict === "mismatch") return { error: "cursor_mismatch" };

  const decoded =
    verdict === "match"
      ? decodeBudgetTransactionSearchCursor(input.cursor)
      : null;
  const pool = decoded
    ? sortedDesc.filter((row) =>
        isBudgetTransactionStrictlyOlderThanCursor(row, decoded),
      )
    : sortedDesc;
  const limit = Math.max(1, input.limit);
  const scanCap = Math.max(
    1,
    input.scanCap ?? BUDGET_TRANSACTION_SEARCH_SCAN_CAP,
  );
  const take = Math.min(pool.length, scanCap);
  const matches: T[] = [];
  let scanned = 0;
  let last: T | null = null;
  for (let i = 0; i < take; i++) {
    const row = pool[i];
    if (!row) break;
    scanned += 1;
    last = row;
    if (input.matches(row)) matches.push(row);
    if (matches.length >= limit) break;
  }
  const hasMore = scanned < pool.length;
  return {
    rows: matches,
    hasMore,
    nextCursor:
      hasMore && last
        ? encodeBudgetTransactionSearchCursor(last, normalizedQuery)
        : null,
    scanned,
  };
}
