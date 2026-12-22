import {
  type BudgetEntryKind,
  type BudgetFlow,
  type BudgetRecurrence,
  budgetCategoryOptionsForFlow,
  defaultRecurrenceForCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import { budgetEntryClassificationForForm } from "@/lib/captain/budget/budget-entry-form-shared";
import type { ForecastLineRef } from "@/lib/captain/budget/budget-forecast-cell-shared";
import { formatBudgetMoneyInput } from "@/lib/captain/budget/budget-money-input-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export function budgetEntriesUrl(path = "/api/budget/entries"): string {
  return withHouseholdPersonQuery(path);
}

export type BudgetFormFocus = "forecast" | "spend";

export type BudgetEntryFormValues = {
  flow: BudgetFlow;
  category: string;
  entryKind: BudgetEntryKind;
  recurrence: BudgetRecurrence | null;
  year: string;
  month: string;
  planned: string;
  actual: string;
  notes: string;
};

export type BudgetEntryPrefill = {
  category: string;
  entryKind: BudgetEntryKind;
  recurrence: BudgetRecurrence | null;
};

export type BudgetEntryFormSheetProps = {
  open: boolean;
  mode: "create" | "edit";
  focus: BudgetFormFocus;
  defaultFlow?: BudgetFlow;
  entry: BudgetEntryRow | null;
  defaultYear: number;
  defaultMonth: number;
  prefill?: BudgetEntryPrefill | null;
  focusPlanned?: boolean;
  forecastRows?: BudgetEntryRow[];
  newLineOnly?: boolean; // true for explicit "add new category line" (toolbar +), false for quick value add (FAB/cells)
  reclassifyLine?: ForecastLineRef | null;
  onOpenChange: (open: boolean) => void;
  onCreated: (entry: BudgetEntryRow) => void;
  onUpdated: (entry: BudgetEntryRow) => void;
  onBulkApplied?: (entries: BudgetEntryRow[]) => void;
  onDeleted: (entryId: string) => void;
  onReclassified?: (result: {
    moved: number;
    deleted: number;
    entries?: BudgetEntryRow[];
    line?: ForecastLineRef;
  }) => void;
};
export function emptyValues(
  year: number,
  month: number,
  focus: BudgetFormFocus,
  flow: BudgetFlow,
  prefill?: BudgetEntryPrefill | null,
): BudgetEntryFormValues {
  const first = budgetCategoryOptionsForFlow(flow)[0];
  const category =
    prefill?.category ??
    first?.value ??
    (flow === "income" ? "Salary — Full-time" : "Rent");
  return {
    flow,
    category,
    entryKind: prefill?.entryKind ?? first?.defaultKind ?? "variable",
    recurrence:
      prefill?.recurrence ??
      (first ? defaultRecurrenceForCategory(category, flow) : "monthly"),
    year: String(year),
    month: String(month),
    planned: "",
    actual: focus === "spend" ? "" : "0",
    notes: "",
  };
}
export function valuesFromEntry(entry: BudgetEntryRow): BudgetEntryFormValues {
  const { entryKind, recurrence } = budgetEntryClassificationForForm(entry);
  return {
    flow: entry.flow,
    category: entry.category,
    entryKind,
    recurrence,
    year: String(entry.year),
    month: String(entry.month),
    planned: formatBudgetMoneyInput(entry.planned),
    actual: formatBudgetMoneyInput(entry.actual),
    notes: entry.notes ?? "",
  };
}
