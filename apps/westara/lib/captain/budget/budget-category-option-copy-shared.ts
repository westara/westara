/**
 * Picker labels for budget category dropdowns — show default kind/recurrence at a glance.
 */

import type {
  BudgetCategoryOption,
  BudgetEntryKind,
  BudgetRecurrence,
} from "@/lib/captain/budget/budget-categories-shared";
import { usesRecurrenceSchedule } from "@/lib/captain/budget/budget-categories-shared";

export type BudgetCategoryPickerLabels = {
  categoryName: (value: string) => string;
  entryKind: (kind: BudgetEntryKind) => string;
  recurrence: (recurrence: BudgetRecurrence) => string;
  emoji?: (value: string) => string;
};

/** e.g. "Insurance · Fixed bill · Yearly" (localized via callbacks). */
export function budgetCategoryPickerLabel(
  option: Pick<
    BudgetCategoryOption,
    "value" | "defaultKind" | "defaultRecurrence" | "hint"
  >,
  labels: BudgetCategoryPickerLabels,
  options?: { includeEmoji?: boolean; includeRecurrence?: boolean },
): string {
  const includeEmoji = options?.includeEmoji ?? false;
  const includeRecurrence = options?.includeRecurrence ?? true;
  const name = labels.categoryName(option.value);
  const prefix =
    includeEmoji && labels.emoji ? `${labels.emoji(option.value)} ` : "";
  if (!option.defaultKind) {
    return `${prefix}${name}`;
  }
  const kind = labels.entryKind(option.defaultKind);
  const scheduleRecurrence = option.defaultRecurrence;
  if (
    !includeRecurrence ||
    !scheduleRecurrence ||
    !usesRecurrenceSchedule(option.defaultKind, scheduleRecurrence)
  ) {
    return `${prefix}${name} · ${kind}`;
  }
  const recurrence = labels.recurrence(scheduleRecurrence);
  return `${prefix}${name} · ${kind} · ${recurrence}`;
}

/** Secondary line for picker rows — kind ± schedule only (no category name). */
export function budgetCategoryPickerMeta(
  option: Pick<BudgetCategoryOption, "defaultKind" | "defaultRecurrence">,
  labels: Pick<BudgetCategoryPickerLabels, "entryKind" | "recurrence">,
): string {
  if (!option.defaultKind) return "";
  return budgetCategoryClassificationChip(
    option.defaultKind,
    option.defaultRecurrence,
    labels,
  );
}

/** Short chip for tables: "Fixed · Yearly" */
export function budgetCategoryClassificationChip(
  entryKind: BudgetEntryKind,
  recurrence: BudgetRecurrence | null,
  labels: Pick<BudgetCategoryPickerLabels, "entryKind" | "recurrence">,
): string {
  if (!usesRecurrenceSchedule(entryKind, recurrence)) {
    return labels.entryKind(entryKind);
  }
  return `${labels.entryKind(entryKind)} · ${labels.recurrence(recurrence ?? "monthly")}`;
}
