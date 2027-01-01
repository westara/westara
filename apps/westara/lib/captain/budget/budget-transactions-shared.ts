/** Client-safe budget line-item transaction types and helpers. */

import {
  type BudgetFlow,
  isBudgetAccountTransferCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetSplitRole,
  budgetTransactionIsSplitIdentity,
} from "@/lib/captain/budget/budget-split-shared";

/**
 * Page size for year-All Actuals fetches — newest first.
 * Month-scoped and fully unfiltered loads stay uncapped.
 * Category-scoped year-All also pages at this size (rare for one category).
 */
export const BUDGET_TRANSACTIONS_YEAR_FETCH_MAX = 500;

/** Max length for `category` query filter (matches storage / form limits). */
export const BUDGET_TRANSACTIONS_CATEGORY_FILTER_MAX = 128;

/**
 * Year-All inbox loads only the newest N txs. Category IST still comes from
 * full-year rollups — so filtering client-side would miss older months.
 * When a category is selected in Year-All, fetch that category from the server.
 */
export function needsServerCategoryScopedTransactions(options: {
  yearAll: boolean;
  category: string | null | undefined;
}): boolean {
  return Boolean(options.yearAll && options.category?.trim());
}

/** Normalize API/client category query — trim + length cap; empty → null. */
export function normalizeBudgetTransactionCategoryFilter(
  raw: string | null | undefined,
): string | null {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed) return null;
  return trimmed.slice(0, BUDGET_TRANSACTIONS_CATEGORY_FILTER_MAX);
}

export type BudgetTransactionRow = {
  id: string;
  /** Booking owner. Used for household write gating on All. */
  userId?: string;
  date: string;
  payee: string;
  /** Original bank text when a rule rewrote `payee` for display. */
  bankPayee?: string | null;
  amount: number;
  flow: BudgetFlow;
  category: string;
  notes: string | null;
  accountId: string | null;
  /** Links to account_statements when imported with Statement check. */
  statementId: string | null;
  /**
   * `account_statements.source` on import-impact rows.
   * Slot tally only. Omitted on the inbox list.
   */
  statementSource?: "camt" | "csv" | "csv_manual" | "ais" | "manual" | null;
  /** Import-impact rows: Holen/manual row linked to one bank line (F7b). */
  linkedImportHash?: string | null;
  importHash: string | null;
  importNote: string | null;
  /**
   * cleared + import_hash = hidden twin (reconcile drop or merge tombstone).
   * Keeps its hash so the same bank line never re-imports; counts as a
   * soft/C-1/Holen duplicate only while its reconcile partner is visible on
   * the same account.
   */
  cleared: boolean;
  transferPairId: string | null;
  /** Import-impact rows, hidden twins only: that partner check, from the server. */
  clearedTwinCovers?: boolean;
  contractId?: string | null;
  /** Legs point at the identity booking. Unsplit / identity: null. */
  splitParentId?: string | null;
  /** `identity` | `leg` | null (unsplit). */
  splitRole?: BudgetSplitRole | null;
  /** Leg count on identity rows (inbox whisper). Unsplit / legs omit. */
  splitLegCount?: number | null;
  /** Distinct leg categories on identity rows (off-plan filter). */
  splitLegCategories?: string[] | null;
  createdAt: string;
  updatedAt: string;
};

/** Opaque cursor for year-All pages (date DESC, createdAt DESC, id DESC). */
export type BudgetTransactionListCursor = {
  date: string;
  createdAt: string;
  id: string;
};

export type BudgetTransactionsPage = {
  rows: BudgetTransactionRow[];
  hasMore: boolean;
  nextCursor: string | null;
};

/** SSR / client seed for Year-All category-scoped inbox. */
export type BudgetCategoryScopedTransactions = {
  category: string;
  rows: BudgetTransactionRow[];
  hasMore: boolean;
  nextCursor: string | null;
};

export function encodeBudgetTransactionCursor(
  row: Pick<BudgetTransactionRow, "date" | "createdAt" | "id">,
): string {
  return `${row.date}\t${row.createdAt}\t${row.id}`;
}

export function decodeBudgetTransactionCursor(
  raw: string | null | undefined,
): BudgetTransactionListCursor | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const parts = trimmed.split("\t");
  if (parts.length !== 3) return null;
  const [date, createdAt, id] = parts;
  if (!date || !createdAt || !id) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return { date, createdAt, id };
}

export function budgetTransactionCursorFromLastRow(
  rows: readonly BudgetTransactionRow[],
): string | null {
  const last = rows[rows.length - 1];
  if (!last) return null;
  return encodeBudgetTransactionCursor(last);
}

/**
 * True when `row` is strictly older than `cursor` under DESC (date, createdAt, id).
 * Matches the SQL predicate used by getBudgetTransactionsPage.
 */
export function isBudgetTransactionStrictlyOlderThanCursor(
  row: Pick<BudgetTransactionRow, "date" | "createdAt" | "id">,
  cursor: BudgetTransactionListCursor,
): boolean {
  if (row.date !== cursor.date) return row.date < cursor.date;
  if (row.createdAt !== cursor.createdAt) {
    return row.createdAt < cursor.createdAt;
  }
  return row.id < cursor.id;
}

type CursorKey = Pick<BudgetTransactionRow, "date" | "createdAt" | "id">;

/** Pure DESC page slice — used by unit tests to lock cursor paging semantics. */
export function paginateBudgetTransactionsDesc<T extends CursorKey>(
  sortedDesc: readonly T[],
  limit: number,
  cursor?: BudgetTransactionListCursor | null,
): { rows: T[]; hasMore: boolean; nextCursor: string | null } {
  const safeLimit = Math.max(1, limit);
  const pool = cursor
    ? sortedDesc.filter((row) =>
        isBudgetTransactionStrictlyOlderThanCursor(row, cursor),
      )
    : sortedDesc;
  const hasMore = pool.length > safeLimit;
  const rows = hasMore ? pool.slice(0, safeLimit) : [...pool];
  const last = rows[rows.length - 1];
  return {
    rows,
    hasMore,
    nextCursor: hasMore && last ? encodeBudgetTransactionCursor(last) : null,
  };
}

/** Dedupe-append for year-All load-more (parent + inbox). */
export function appendBudgetTransactionPages(
  existing: readonly BudgetTransactionRow[],
  extra: readonly BudgetTransactionRow[],
): BudgetTransactionRow[] {
  if (extra.length === 0) return [...existing];
  const seen = new Set(existing.map((row) => row.id));
  const appended = extra.filter((row) => !seen.has(row.id));
  if (appended.length === 0) return [...existing];
  return [...existing, ...appended];
}

export type BudgetTransactionCreateInput = {
  date: string;
  payee?: string;
  /** Set by Autopilot when a rule rewrites the display title. */
  bankPayee?: string | null;
  amount: number;
  flow?: BudgetFlow;
  category: string;
  notes?: string | null;
  /** Required on create — spending/income must belong to a Captain account. */
  accountId: string;
  statementId?: string | null;
  importHash?: string | null;
  /**
   * Legacy `bankcsv:date|amount|text` sent with a ref-keyed line.
   * The server may claim one stored row on this account and upgrade it.
   */
  legacyImportHash?: string | null;
  importNote?: string | null;
  cleared?: boolean;
  /**
   * Bulk bank import only: full parsed booking text for the C-1 card slip
   * window match, and the text the saved row keeps. Absent = `payee` alone.
   */
  slotMatchText?: string;
};

export type BudgetTransactionPatchInput = Partial<
  Omit<
    BudgetTransactionCreateInput,
    "accountId" | "importHash" | "cleared" | "slotMatchText"
  >
> & {
  accountId?: string;
};

/** Whether a transaction row contributes to auto-rollup budget_entries.actual. */
export function budgetTransactionCountsTowardRollup(row: {
  category: string;
  cleared: boolean;
  importHash: string | null;
  splitRole?: BudgetSplitRole | null;
}): boolean {
  if (budgetTransactionIsSplitIdentity(row)) return false;
  if (isBudgetAccountTransferCategory(row.category)) return false;
  if (!row.cleared) return true;
  return !row.importHash?.trim();
}

/** Cleared hashed twins and identity-with-legs stay off the inbox. Legs list. */
export function budgetTransactionIsInboxHidden(row: {
  cleared: boolean;
  importHash: string | null;
  splitRole?: BudgetSplitRole | null;
}): boolean {
  if (budgetTransactionIsSplitIdentity(row)) return true;
  return row.cleared && Boolean(row.importHash?.trim());
}

export function isBudgetTransactionTempId(id: string): boolean {
  return id.startsWith("temp-");
}

export function monthKeyFromBudgetTransactionDate(
  isoDate: string,
): string | null {
  const period = periodFromBudgetTransactionDate(isoDate);
  if (!period) return null;
  return `${period.year}-${String(period.month).padStart(2, "0")}`;
}

/** Inclusive calendar-month span covering the given ISO dates. */
export function monthDateBoundsFromIsoDates(dates: readonly string[]): {
  start: string;
  end: string;
  monthKeys: Set<string>;
} | null {
  const monthKeys = new Set<string>();
  for (const date of dates) {
    const key = monthKeyFromBudgetTransactionDate(date);
    if (key) monthKeys.add(key);
  }
  if (monthKeys.size === 0) return null;
  const keys = [...monthKeys].sort();
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (!first || !last) return null;
  const [lastYear, lastMonth] = last.split("-").map(Number);
  if (!lastYear || !lastMonth) return null;
  const lastDay = new Date(Date.UTC(lastYear, lastMonth, 0)).getUTCDate();
  return {
    start: `${first}-01`,
    end: `${last}-${String(lastDay).padStart(2, "0")}`,
    monthKeys,
  };
}

export function periodFromBudgetTransactionDate(date: string): {
  year: number;
  month: number;
} | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isInteger(year) || !Number.isInteger(month)) return null;
  if (month < 1 || month > 12) return null;
  return { year, month };
}
