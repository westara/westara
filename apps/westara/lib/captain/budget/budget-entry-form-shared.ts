/** Client-safe helpers for budget entry edit/create forms. */

import type {
  BudgetEntryKind,
  BudgetFlow,
  BudgetRecurrence,
} from "@/lib/captain/budget/budget-categories-shared";
import { usesRecurrenceSchedule } from "@/lib/captain/budget/budget-categories-shared";
import { budgetCategoryMessageKey } from "@/lib/captain/budget/budget-category-slugs";
import { normalizeBudgetCustomCategoryLabel } from "@/lib/captain/budget/budget-custom-categories-shared";
import { isBudgetTransactionRollupEntry } from "@/lib/captain/budget/budget-rollup-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

export type BudgetEntryFormClassification = {
  entryKind: BudgetEntryKind;
  recurrence: BudgetRecurrence | null;
};

/**
 * Normalize a DB row's classification to match what the edit form displays.
 * Only **income auto-rollup markers** present as fixed monthly for planning.
 * True variable income lines (e.g. Capital Returns) keep entryKind=variable so
 * they do not collide with a separate fixed plan line for the same category.
 */
export function budgetEntryClassificationForForm(
  entry: Pick<BudgetEntryRow, "flow" | "entryKind" | "recurrence" | "notes">,
): BudgetEntryFormClassification {
  let entryKind = entry.entryKind;
  let recurrence = entry.recurrence;

  if (
    entry.flow === "income" &&
    entryKind === "variable" &&
    isBudgetTransactionRollupEntry(entry)
  ) {
    entryKind = "fixed";
    recurrence = "monthly";
  }

  const hasSchedule = usesRecurrenceSchedule(entryKind, recurrence);
  return {
    entryKind,
    recurrence: hasSchedule ? recurrence || "monthly" : null,
  };
}

/**
 * Resolve which budget_entries row a forecast create should PATCH.
 * Never attach a fixed/one_time line save onto a variable auto-rollup row for
 * the same category (Kapitalerträge fixed + variable twin).
 */
export function findForecastMonthEntryForForm(
  rows: readonly BudgetEntryRow[],
  opts: {
    year: number;
    month: number;
    category: string;
    flow: BudgetFlow;
    entryKind: BudgetEntryKind;
    recurrence: BudgetRecurrence | null;
    /** Grid line kind before form remapping — prefer this when set. */
    lineEntryKind?: BudgetEntryKind | null;
  },
): BudgetEntryRow | null {
  const recNorm = usesRecurrenceSchedule(opts.entryKind, opts.recurrence)
    ? opts.recurrence || "monthly"
    : "";
  const exact = rows.find(
    (r) =>
      r.year === opts.year &&
      r.month === opts.month &&
      r.category === opts.category &&
      r.flow === opts.flow &&
      r.entryKind === opts.entryKind &&
      (r.recurrence || "") === recNorm,
  );
  if (exact) return exact;

  // Only variable (or income-rollup planning) lines may target auto-rollup rows.
  const lineKind = opts.lineEntryKind ?? opts.entryKind;
  if (lineKind !== "variable" && opts.entryKind !== "variable") {
    return null;
  }

  return (
    rows.find(
      (r) =>
        r.year === opts.year &&
        r.month === opts.month &&
        r.category === opts.category &&
        r.flow === opts.flow &&
        isBudgetTransactionRollupEntry(r),
    ) ?? null
  );
}

export function budgetEntryClassificationChanged(
  current: BudgetEntryFormClassification,
  baseline: BudgetEntryFormClassification,
): boolean {
  return (
    current.entryKind !== baseline.entryKind ||
    current.recurrence !== baseline.recurrence
  );
}

/**
 * Classification used when writing planned amounts across months (apply-scope).
 *
 * Income auto-rollup rows are shown as fixed monthly in the form, but the DB
 * unique key is still variable + "". Bulk fill must target that key so the
 * same grid line updates — otherwise only single-month PATCH (by id) works.
 */
export function resolveApplyScopePersistClassification(args: {
  entry: Pick<
    BudgetEntryRow,
    "entryKind" | "recurrence" | "notes" | "flow"
  > | null;
  formEntryKind: BudgetEntryKind;
  formRecurrence: BudgetRecurrence | null;
}): BudgetEntryFormClassification {
  const { entry, formEntryKind, formRecurrence } = args;
  if (entry && isBudgetTransactionRollupEntry(entry)) {
    return {
      entryKind: entry.entryKind,
      recurrence: null,
    };
  }
  return {
    entryKind: formEntryKind,
    recurrence: usesRecurrenceSchedule(formEntryKind, formRecurrence)
      ? formRecurrence
      : null,
  };
}

/**
 * Field caption under Kategorie. Built-in rows use locale copy — never the
 * English catalog `option.hint`. Custom / platform rows may keep a free hint.
 */
export function resolveBudgetFormCategoryHint(input: {
  category: string;
  localizedHint: string | undefined;
  catalogHint?: string | null;
  customHintToken: string;
}): string | undefined {
  const localized = input.localizedHint?.trim();
  if (budgetCategoryMessageKey(input.category)) {
    return localized || undefined;
  }
  const catalog = input.catalogHint?.trim();
  if (catalog && catalog !== input.customHintToken) return catalog;
  return undefined;
}

/** Skip auto-picking Rent/Groceries while the captain is naming a custom line. */
export function shouldAssignDefaultForecastCategory(input: {
  isCustomCategory: boolean;
  category: string;
  availableValues: readonly string[];
}): boolean {
  if (input.isCustomCategory) return false;
  if (input.availableValues.length === 0) return false;
  return !input.availableValues.includes(input.category);
}

export function resolveBudgetFormSubmitCategory(input: {
  isCustomCategory: boolean;
  customLabel: string;
  category: string;
}): string {
  if (input.isCustomCategory) {
    return normalizeBudgetCustomCategoryLabel(input.customLabel);
  }
  return input.category.trim();
}
