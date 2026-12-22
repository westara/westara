/** Client-safe starter forecast skeleton — zero-plan rows for empty households. */

import type {
  BudgetEntryKind,
  BudgetFlow,
  BudgetRecurrence,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  defaultKindForCategory,
  defaultRecurrenceForCategory,
} from "@/lib/captain/budget/budget-categories-shared";

export const BUDGET_STARTER_SKELETON_NOTES =
  "Starter plan line — fill in your amount";

export type BudgetStarterSkeletonSpec = {
  category: string;
  flow: BudgetFlow;
};

/** Canonical categories seeded when a household has no budget data yet. */
export const BUDGET_STARTER_SKELETON_SPECS: readonly BudgetStarterSkeletonSpec[] =
  [
    { category: "Salary — Full-time", flow: "income" },
    { category: "Rent", flow: "expense" },
    { category: "Utilities", flow: "expense" },
    { category: "Insurance", flow: "expense" },
    { category: "Groceries", flow: "expense" },
  ] as const;

export type BudgetStarterSkeletonLine = BudgetStarterSkeletonSpec & {
  entryKind: BudgetEntryKind;
  recurrence: BudgetRecurrence | null;
};

export function budgetStarterSkeletonLines(): BudgetStarterSkeletonLine[] {
  return BUDGET_STARTER_SKELETON_SPECS.map((spec) => {
    const entryKind =
      defaultKindForCategory(spec.category, spec.flow) ?? "variable";
    return {
      ...spec,
      entryKind,
      recurrence: defaultRecurrenceForCategory(spec.category, spec.flow),
    };
  });
}

export function isBudgetStarterSkeletonEntry(row: {
  notes: string | null;
}): boolean {
  return row.notes === BUDGET_STARTER_SKELETON_NOTES;
}
