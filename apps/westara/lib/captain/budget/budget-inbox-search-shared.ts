/**
 * Client-safe text search for the Actuals transaction inbox.
 * Filters the already-loaded list (category-scoped or period page).
 */

import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";

export const BUDGET_INBOX_SEARCH_MAX_LENGTH = 64;
export const BUDGET_INBOX_SEARCH_QUERY = "search";

/** Trim, collapse whitespace, lowercase, cap — empty string means no search. */
export function normalizeBudgetInboxSearchQuery(
  raw: string | null | undefined,
): string {
  return foldEuropeanLetters((raw ?? "").trim().replace(/\s+/g, " ")).slice(
    0,
    BUDGET_INBOX_SEARCH_MAX_LENGTH,
  );
}

export type BudgetInboxSearchableRow = Pick<
  BudgetTransactionRow,
  | "payee"
  | "bankPayee"
  | "category"
  | "importNote"
  | "notes"
  | "amount"
  | "date"
  | "flow"
  | "accountId"
>;

/**
 * Case-insensitive substring match across payee, category, notes, amount, date, flow.
 * Pass `categoryLabel` so localized names (e.g. Verkaufserlöse) match too.
 * Pass `accountLabel` so Account-column names are searchable.
 */
export function budgetTransactionMatchesSearch(
  row: BudgetInboxSearchableRow,
  normalizedQuery: string,
  options?: { categoryLabel?: string; accountLabel?: string | null },
): boolean {
  if (!normalizedQuery) return true;

  const fields: Array<string | null | undefined> = [
    row.payee,
    row.bankPayee,
    row.category,
    options?.categoryLabel,
    options?.accountLabel,
    row.importNote,
    row.notes,
    row.date,
    row.flow,
    String(row.amount),
  ];

  for (const field of fields) {
    if (
      field &&
      foldEuropeanLetters(field.replace(/\s+/g, " ")).includes(normalizedQuery)
    ) {
      return true;
    }
  }
  return false;
}

export function filterBudgetTransactionsBySearch<
  T extends BudgetInboxSearchableRow,
>(
  rows: readonly T[],
  rawQuery: string | null | undefined,
  options?: {
    categoryLabel?: (category: string) => string;
    accountLabel?: (accountId: string | null | undefined) => string | null;
  },
): T[] {
  const query = normalizeBudgetInboxSearchQuery(rawQuery);
  if (!query) return [...rows];
  return rows.filter((row) =>
    budgetTransactionMatchesSearch(row, query, {
      categoryLabel: options?.categoryLabel?.(row.category),
      accountLabel: options?.accountLabel?.(row.accountId),
    }),
  );
}
