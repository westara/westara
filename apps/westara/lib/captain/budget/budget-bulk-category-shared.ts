import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";

/** Most bookings one request may recategorize (same cap as a bulk move). */
export const BUDGET_BULK_CATEGORY_MAX = 500;

export type BudgetBulkCategoryItem = { id: string; category: string };

/**
 * Income and spending have their own category lists, so one category can only
 * go to a selection of one kind. Null: nothing selected, or both kinds.
 */
export function budgetBulkCategoryFlow(
  rows: readonly { flow: BudgetFlow }[],
): BudgetFlow | null {
  const first = rows[0]?.flow;
  if (!first) return null;
  return rows.every((row) => row.flow === first) ? first : null;
}
