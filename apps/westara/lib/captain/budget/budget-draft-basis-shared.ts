/** Client-safe: the months a plan draft is built from. */

import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

export const BUDGET_DRAFT_BASIS_MONTHS = 12;

export type BudgetDraftBasisMonth = {
  year: number;
  month: number;
  /** Something was booked in it, apart from transfers between own accounts. */
  covered: boolean;
};

export type BudgetDraftBasis = {
  /** Twelve months, oldest first. Each calendar month appears once. */
  months: BudgetDraftBasisMonth[];
  coveredCount: number;
};

const monthKey = (year: number, month: number) => year * 12 + month - 1;

function basisUpTo(rows: readonly BudgetEntryRow[], last: number) {
  const booked = new Set(
    rows
      .filter(
        (row) =>
          row.actual > 0 && !isBudgetAccountTransferCategory(row.category),
      )
      .map((row) => monthKey(row.year, row.month)),
  );
  const months = Array.from({ length: BUDGET_DRAFT_BASIS_MONTHS }, (_, i) => {
    const key = last - BUDGET_DRAFT_BASIS_MONTHS + 1 + i;
    return {
      year: Math.floor(key / 12),
      month: (key % 12) + 1,
      covered: booked.has(key),
    };
  });
  return {
    months,
    coveredCount: months.filter((month) => month.covered).length,
  };
}

/** The last twelve complete months. The running one only on request. */
export function budgetDraftBasis(
  rows: readonly BudgetEntryRow[],
  now: { year: number; month: number },
  includeCurrentMonth = false,
): BudgetDraftBasis {
  const current = monthKey(now.year, now.month);
  return basisUpTo(rows, includeCurrentMonth ? current : current - 1);
}

/** January to December of one year. */
export function budgetDraftCalendarYearBasis(
  rows: readonly BudgetEntryRow[],
  year: number,
): BudgetDraftBasis {
  return basisUpTo(rows, monthKey(year, 12));
}
