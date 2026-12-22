/** Client-safe helpers for forecast planned-amount apply scope. */

import type {
  BudgetEntryKind,
  BudgetRecurrence,
} from "@/lib/captain/budget/budget-categories-shared";
import type { ForecastLineRef } from "@/lib/captain/budget/budget-forecast-cell-shared";
import { forecastLineMatchesRow } from "@/lib/captain/budget/budget-forecast-cell-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { monthLabel } from "@/lib/captain/budget/budget-shared";

export const BUDGET_APPLY_SCOPES = [
  "month",
  "rest_of_year",
  "full_year",
] as const;

export type BudgetApplyScope = (typeof BUDGET_APPLY_SCOPES)[number];

export function supportsBudgetApplyScope(
  entryKind: BudgetEntryKind,
  recurrence: BudgetRecurrence | null,
): boolean {
  if (entryKind === "one_time") return false;
  if (entryKind === "variable") return true;
  // Monthly fixed bills + fixed without a billing rhythm (e.g. Insurance).
  // Quarterly/half-yearly/yearly use spread anchors — not per-month fill.
  if (entryKind === "fixed") {
    return recurrence === null || recurrence === "monthly";
  }
  return false;
}

export function supportsBulkMonthApply(
  entryKind: BudgetEntryKind,
  recurrence: BudgetRecurrence | null,
): boolean {
  return supportsBudgetApplyScope(entryKind, recurrence);
}

export function resolveApplyScopeMonths(
  scope: BudgetApplyScope,
  anchorMonth: number,
): number[] {
  if (scope === "month") return [anchorMonth];
  if (scope === "rest_of_year") {
    const months: number[] = [];
    for (let month = anchorMonth; month <= 12; month += 1) {
      months.push(month);
    }
    return months;
  }
  return Array.from({ length: 12 }, (_, index) => index + 1);
}

export function applyScopeOptionLabel(
  scope: BudgetApplyScope,
  anchorMonth: number,
  year: number,
): string {
  const months = resolveApplyScopeMonths(scope, anchorMonth);
  if (scope === "month") {
    return `This month only (${monthLabel(anchorMonth)})`;
  }
  if (scope === "rest_of_year") {
    const last = months[months.length - 1] ?? anchorMonth;
    return `Rest of ${year} (${monthLabel(anchorMonth)}–${monthLabel(last)} · ${months.length} mo)`;
  }
  return `Full year ${year} (${months.length} mo)`;
}

export function lineRefFromValues(args: {
  flow: BudgetEntryRow["flow"];
  category: string;
  entryKind: BudgetEntryKind;
  recurrence: BudgetRecurrence | null;
}): ForecastLineRef {
  const recurrence =
    args.entryKind === "fixed"
      ? args.recurrence === null
        ? null
        : (args.recurrence ?? "monthly")
      : null;
  return {
    key: `${args.flow}:${args.entryKind}:${recurrence ?? "once"}:${args.category}`,
    category: args.category,
    flow: args.flow,
    entryKind: args.entryKind,
    recurrence,
  };
}

export function applyScopeHasMixedPlanned(
  rows: BudgetEntryRow[],
  line: ForecastLineRef,
  year: number,
  scope: BudgetApplyScope,
  anchorMonth: number,
): boolean {
  if (scope === "month") return false;
  const months = resolveApplyScopeMonths(scope, anchorMonth);
  const plannedValues = new Set<number>();
  for (const month of months) {
    const row = rows.find(
      (candidate) =>
        forecastLineMatchesRow(line, candidate, year) &&
        candidate.month === month,
    );
    if (row) plannedValues.add(row.planned);
  }
  return plannedValues.size > 1;
}

export function countLineMonthsInScope(
  rows: BudgetEntryRow[],
  line: ForecastLineRef,
  year: number,
  scope: BudgetApplyScope,
  anchorMonth: number,
): number {
  const months = resolveApplyScopeMonths(scope, anchorMonth);
  return months.filter((month) =>
    rows.some(
      (row) => forecastLineMatchesRow(line, row, year) && row.month === month,
    ),
  ).length;
}
