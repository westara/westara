import type { useTranslations } from "next-intl";
import { useCallback } from "react";

import type {
  BudgetCategoryOption,
  BudgetEntryKind,
  BudgetFlow,
  BudgetRecurrence,
} from "@/lib/captain/budget/budget-categories-shared";
import { usesRecurrenceSchedule } from "@/lib/captain/budget/budget-categories-shared";
import { budgetCategoryEmoji } from "@/lib/captain/budget/budget-category-icons-shared";
import { resolveBudgetCategoryLabel } from "@/lib/captain/budget/budget-category-label-shared";
import {
  budgetCategoryClassificationChip,
  budgetCategoryPickerLabel,
  budgetCategoryPickerMeta,
} from "@/lib/captain/budget/budget-category-option-copy-shared";
import { budgetCategoryMessageKey } from "@/lib/captain/budget/budget-category-slugs";
import { formatMessage } from "@/lib/i18n/message-format";

type BudgetTranslator = ReturnType<typeof useTranslations<"budget">>;
type CashTranslator = ReturnType<typeof useTranslations<"cash">>;

export function useBudgetCopyLabels(
  t: BudgetTranslator,
  tCash: CashTranslator,
) {
  const categoryLabel = useCallback(
    (category: string) => resolveBudgetCategoryLabel(category, t, tCash),
    [t, tCash],
  );

  const categoryHint = useCallback(
    (category: string) => {
      const slug = budgetCategoryMessageKey(category);
      if (!slug) return undefined;
      try {
        return t(`categoryHints.${slug}`);
      } catch {
        return undefined;
      }
    },
    [t],
  );

  const categoryDisplayLabel = useCallback(
    (category: string) =>
      `${budgetCategoryEmoji(category)} ${categoryLabel(category)}`,
    [categoryLabel],
  );

  /**
   * Always pass `flow` for correct income vs expense wording.
   * Default `"expense"` is only for rare legacy one-arg call sites.
   */
  const entryKindLabel = useCallback(
    (kind: BudgetEntryKind, flow: BudgetFlow = "expense") =>
      flow === "income"
        ? t(`entryKind.${kind}.labelIncome`)
        : t(`entryKind.${kind}.label`),
    [t],
  );

  const entryKindHelp = useCallback(
    (kind: BudgetEntryKind, flow: BudgetFlow = "expense") =>
      flow === "income"
        ? t(`entryKind.${kind}.helpIncome`)
        : t(`entryKind.${kind}.help`),
    [t],
  );

  const entryKindShort = useCallback(
    (kind: BudgetEntryKind, flow: BudgetFlow = "expense") =>
      flow === "income"
        ? t(`entryKind.${kind}.shortIncome`)
        : t(`entryKind.${kind}.short`),
    [t],
  );

  const labelsForFlow = useCallback(
    (flow: BudgetFlow = "expense") => ({
      categoryName: categoryLabel,
      entryKind: (kind: BudgetEntryKind) => entryKindLabel(kind, flow),
      recurrence: (recurrence: BudgetRecurrence) =>
        t(`recurrence.${recurrence}`),
      emoji: budgetCategoryEmoji,
    }),
    [categoryLabel, entryKindLabel, t],
  );

  const categoryPickerLabel = useCallback(
    (
      option: BudgetCategoryOption,
      includeEmoji = false,
      flow: BudgetFlow = "expense",
    ) =>
      budgetCategoryPickerLabel(option, labelsForFlow(flow), { includeEmoji }),
    [labelsForFlow],
  );

  const categoryPickerMeta = useCallback(
    (
      option: Pick<BudgetCategoryOption, "defaultKind" | "defaultRecurrence">,
      flow: BudgetFlow = "expense",
    ) => budgetCategoryPickerMeta(option, labelsForFlow(flow)),
    [labelsForFlow],
  );

  const categoryClassificationChip = useCallback(
    (
      entryKind: BudgetEntryKind,
      recurrence: BudgetRecurrence | null,
      flow: BudgetFlow = "expense",
    ) =>
      budgetCategoryClassificationChip(
        entryKind,
        recurrence,
        labelsForFlow(flow),
      ),
    [labelsForFlow],
  );

  const categoryDefaultsHint = useCallback(
    (
      entryKind: BudgetEntryKind,
      recurrence: BudgetRecurrence | null,
      flow: BudgetFlow = "expense",
    ) => {
      const kind = entryKindLabel(entryKind, flow);
      if (!usesRecurrenceSchedule(entryKind, recurrence)) {
        return formatMessage(t.raw("form.categoryDefaultsHint"), { kind });
      }
      const schedule = t(`recurrence.${recurrence ?? "monthly"}`);
      return formatMessage(t.raw("form.categoryDefaultsHintWithSchedule"), {
        kind,
        schedule,
      });
    },
    [entryKindLabel, t],
  );

  return {
    categoryLabel,
    categoryHint,
    categoryDisplayLabel,
    entryKindLabel,
    entryKindHelp,
    entryKindShort,
    labelsForFlow,
    categoryPickerLabel,
    categoryPickerMeta,
    categoryClassificationChip,
    categoryDefaultsHint,
  };
}
