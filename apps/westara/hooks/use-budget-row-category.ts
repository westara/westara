"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useBudgetCustomCategories } from "@/hooks/use-budget-custom-categories";
import { useBudgetOutboxEnabled } from "@/hooks/use-budget-outbox";
import { useBudgetPlatformOverrides } from "@/hooks/use-budget-platform-overrides";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useUndoStack } from "@/hooks/use-undo-stack";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import {
  type BudgetCategoryOption,
  type BudgetFlow,
  isUncategorizedBudgetCategory,
  UNCATEGORIZED_BUDGET_CATEGORY,
} from "@/lib/captain/budget/budget-categories-shared";
import { budgetCategoryOptionsWithCustom } from "@/lib/captain/budget/budget-custom-categories-shared";
import { budgetInboxPayeeDisplay } from "@/lib/captain/budget/budget-inbox-payee-display-shared";
import { localBrandCategory } from "@/lib/captain/budget/budget-local-brand-categories-shared";
import {
  patchBudgetTransactionWithOutbox,
  revertBudgetTransactionPatchWithOutbox,
} from "@/lib/captain/budget/budget-outbox-client";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

export type BudgetRowCategory = {
  /** Categories that fit the booking: income and spending have their own. */
  optionsFor: (flow: BudgetFlow) => readonly BudgetCategoryOption[];
  /** A known shop, offered first in the list. Null when nothing is known. */
  suggestionFor: (row: BudgetTransactionRow) => string | null;
  labelFor: (row: BudgetTransactionRow) => string;
  save: (row: BudgetTransactionRow, category: string) => Promise<void>;
  /** Take the category off again. */
  clear: (row: BudgetTransactionRow) => Promise<void>;
  /** Whose bookings are on screen, for a rule made from a row. */
  person: string | null;
  /** Load the list again, after a rule changed other bookings too. */
  refresh: () => void;
};

/**
 * Set a booking's category in the list, without opening it. Works offline like
 * the edit sheet, and one Undo puts the old category back.
 */
export function useBudgetRowCategory(
  mergeRow: (row: BudgetTransactionRow) => void,
  { person, refresh }: Pick<BudgetRowCategory, "person" | "refresh">,
): BudgetRowCategory {
  const copy = useBudgetCopy();
  const { categories: custom } = useBudgetCustomCategories();
  const { overrides } = useBudgetPlatformOverrides();
  const outboxEnabled = useBudgetOutboxEnabled();
  const queryClient = useQueryClient();
  const { push } = useUndoStack();
  const { toastCaptainError } = useCaptainErrorToast();
  const options = useMemo(
    () => ({
      income: budgetCategoryOptionsWithCustom("income", custom, overrides),
      expense: budgetCategoryOptionsWithCustom("expense", custom, overrides),
    }),
    [custom, overrides],
  );

  const optionsFor = useCallback(
    (flow: BudgetFlow) => options[flow],
    [options],
  );

  const suggestionFor = useCallback(
    (row: BudgetTransactionRow) => {
      if (row.flow !== "expense") return null;
      if (!isUncategorizedBudgetCategory(row.category)) return null;
      const brand = localBrandCategory(row.payee);
      return brand && options.expense.some((option) => option.value === brand)
        ? brand
        : null;
    },
    [options],
  );

  const labelFor = useCallback(
    (row: BudgetTransactionRow) =>
      budgetInboxPayeeDisplay(row.payee, {
        imported: Boolean(row.importHash?.trim()),
        bankPayee: row.bankPayee,
      }).title ||
      row.payee ||
      copy.categoryLabel(row.category),
    [copy],
  );

  function show(row: BudgetTransactionRow) {
    mergeRow(row);
    invalidateCaptainBarStats(queryClient);
  }

  async function clear(prior: BudgetTransactionRow) {
    try {
      show(
        await patchBudgetTransactionWithOutbox(
          prior.id,
          { category: UNCATEGORIZED_BUDGET_CATEGORY, flow: prior.flow },
          { useOutbox: outboxEnabled, prior },
        ),
      );
    } catch (error) {
      toastCaptainError(copy.toast.couldNotSave, error);
    }
  }

  async function save(prior: BudgetTransactionRow, category: string) {
    if (!category || category === prior.category) return;
    const write = () =>
      patchBudgetTransactionWithOutbox(
        prior.id,
        { category, flow: prior.flow },
        { useOutbox: outboxEnabled, prior },
      );
    try {
      show(await write());
    } catch (error) {
      toastCaptainError(copy.toast.couldNotSave, error);
      return;
    }
    if (outboxEnabled && !navigator.onLine) {
      toast.message(copy.miniSheet.toastQueuedUpdate);
    }
    push({
      id: crypto.randomUUID(),
      label: `${labelFor(prior)} · ${copy.categoryLabel(category)}`,
      payload: { prior, category },
      undo: async () =>
        show(
          await revertBudgetTransactionPatchWithOutbox(
            prior.id,
            { category: prior.category, flow: prior.flow },
            { useOutbox: outboxEnabled, prior },
          ),
        ),
      redo: async () => show(await write()),
    });
  }

  return {
    optionsFor,
    suggestionFor,
    labelFor,
    save,
    clear,
    person,
    refresh,
  };
}
