import { excludesFromBudgetTotals } from "@/lib/captain/budget/budget-categories-shared";
import {
  budgetEntryActualForAggregation,
  collectBudgetRollupBuckets,
} from "@/lib/captain/budget/budget-rollup-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { filterBudgetByYearMonth } from "@/lib/captain/budget/budget-shared";

export type BudgetEnvelopeOverspend = {
  category: string;
  planned: number;
  actual: number;
  overBy: number;
};

export type BudgetEnvelopeSnapshot = {
  cashOnHand: number;
  assigned: number;
  available: number;
  overspent: BudgetEnvelopeOverspend[];
};

/** Cash realism: treasury cash minus expense envelopes assigned this month. */
export function computeBudgetEnvelopeSnapshot(
  cashOnHand: number,
  rows: BudgetEntryRow[],
  year: number,
  month: number,
): BudgetEnvelopeSnapshot {
  const monthRows = filterBudgetByYearMonth(rows, year, month);
  const rollupBuckets = collectBudgetRollupBuckets(monthRows);
  let assigned = 0;
  // Rollup-aware actuals live on a separate row (planned=0) while fixed plans keep
  // planned>0 with actual=0. Per-row overspend never fires for that split —
  // aggregate by category (same actual dedupe as sumBudgetPlannedAndActual).
  const byCategory = new Map<string, { planned: number; actual: number }>();

  for (const row of monthRows) {
    if (row.flow !== "expense" || excludesFromBudgetTotals(row)) continue;
    assigned += row.planned;
    const bucket = byCategory.get(row.category) ?? { planned: 0, actual: 0 };
    bucket.planned += row.planned;
    bucket.actual += budgetEntryActualForAggregation(row, rollupBuckets);
    byCategory.set(row.category, bucket);
  }

  const overspent: BudgetEnvelopeOverspend[] = [];
  for (const [category, totals] of byCategory) {
    if (totals.planned > 0 && totals.actual > totals.planned) {
      overspent.push({
        category,
        planned: totals.planned,
        actual: totals.actual,
        overBy: totals.actual - totals.planned,
      });
    }
  }

  overspent.sort((a, b) => b.overBy - a.overBy);

  return {
    cashOnHand,
    assigned,
    available: cashOnHand - assigned,
    overspent,
  };
}
