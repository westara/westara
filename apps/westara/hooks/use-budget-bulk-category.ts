"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useUndoStack } from "@/hooks/use-undo-stack";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import {
  BUDGET_BULK_CATEGORY_MAX,
  budgetBulkCategoryFlow,
} from "@/lib/captain/budget/budget-bulk-category-shared";
import { categorizeBudgetTransactionsClient } from "@/lib/captain/budget/budget-transactions-client-shared";
import {
  type BudgetTransactionRow,
  isBudgetTransactionTempId,
} from "@/lib/captain/budget/budget-transactions-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

/**
 * One category for every selected booking. One request, all or nothing, and
 * one Undo that gives each booking its own old category back.
 */
export function useBudgetBulkCategory({
  rows,
  selected,
  mergeRows,
  clearSelection,
}: {
  rows: readonly BudgetTransactionRow[];
  selected: ReadonlySet<string>;
  mergeRows: (rows: readonly BudgetTransactionRow[]) => void;
  clearSelection: () => void;
}) {
  const t = useTranslations("budget.review");
  const copy = useBudgetCopy();
  const queryClient = useQueryClient();
  const { push } = useUndoStack();
  const { toastCaptainError } = useCaptainErrorToast();
  const [busy, setBusy] = useState(false);
  const picked = useMemo(
    () => rows.filter((row) => selected.has(row.id)),
    [rows, selected],
  );
  const flow = budgetBulkCategoryFlow(picked);
  const tooMany = picked.length > BUDGET_BULK_CATEGORY_MAX;
  /** Why the button waits, in the reader's words. */
  const blocked = tooMany
    ? t("bulkTooMany")
    : picked.length > 0 && !flow
      ? t("bulkMixed")
      : picked.some((row) => isBudgetTransactionTempId(row.id))
        ? t("bulkSyncing")
        : null;

  async function apply(category: string) {
    const priors = picked.filter((row) => row.category !== category);
    if (busy || blocked || priors.length === 0) return;
    const write = async (next: readonly BudgetTransactionRow[]) => {
      await categorizeBudgetTransactionsClient(
        next.map((row) => ({ id: row.id, category: row.category })),
      );
      const updatedAt = new Date().toISOString();
      mergeRows(next.map((row) => ({ ...row, updatedAt })));
      invalidateCaptainBarStats(queryClient);
    };
    const changed = priors.map((row) => ({ ...row, category }));
    await withBusy(setBusy, async () => {
      try {
        await write(changed);
      } catch (error) {
        toastCaptainError(copy.toast.couldNotSave, error);
        return;
      }
      clearSelection();
      push({
        id: crypto.randomUUID(),
        label: t("bulkDone", {
          count: priors.length,
          category: copy.categoryLabel(category),
        }),
        payload: { ids: priors.map((row) => row.id), category },
        undo: () => write(priors),
        redo: () => write(changed),
      });
    });
  }

  return { flow, blocked, busy, apply };
}
