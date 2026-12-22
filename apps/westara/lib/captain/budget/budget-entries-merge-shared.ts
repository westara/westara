/** Client-safe merge helpers for budget_entries local state after mutations. */

import {
  type ForecastLineRef,
  forecastLineMatchesRow,
} from "@/lib/captain/budget/budget-forecast-cell-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

export function mergeBudgetEntry(
  rows: BudgetEntryRow[],
  entry: BudgetEntryRow,
): BudgetEntryRow[] {
  const idx = rows.findIndex((r) => r.id === entry.id);
  if (idx === -1) {
    return [...rows, entry].sort((a, b) => {
      if (a.year !== b.year) return a.year - b.year;
      if (a.month !== b.month) return a.month - b.month;
      return a.category.localeCompare(b.category);
    });
  }
  const next = [...rows];
  next[idx] = entry;
  return next;
}

export function mergeBudgetEntries(
  rows: BudgetEntryRow[],
  entries: BudgetEntryRow[],
): BudgetEntryRow[] {
  return entries.reduce((acc, entry) => mergeBudgetEntry(acc, entry), rows);
}

/**
 * Apply a reclassify API result without dropping months outside the migrate scope.
 *
 * Previously the client removed *all* year rows for the old line key, then merged
 * only the migrated entries — so a rest-of-year / this-month reclass wiped
 * out-of-scope months from the grid until a full refresh.
 */
export function applyReclassifyResultToRows(
  rows: BudgetEntryRow[],
  oldLine: ForecastLineRef,
  year: number,
  entries: BudgetEntryRow[],
): BudgetEntryRow[] {
  if (entries.length === 0) return rows;

  const migratedMonths = new Set(entries.map((entry) => entry.month));
  const kept = rows.filter((row) => {
    if (!forecastLineMatchesRow(oldLine, row, year)) return true;
    return !migratedMonths.has(row.month);
  });
  return mergeBudgetEntries(kept, entries);
}
