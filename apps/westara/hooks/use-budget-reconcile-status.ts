"use client";

import { useMemo } from "react";

import { useBudgetReconcileKeepBothKeys } from "@/hooks/use-budget-reconcile-keep-both";
import {
  type BudgetReconcileAccountHints,
  budgetReconcileContextFromHints,
} from "@/lib/captain/budget/budget-reconcile-shared";
import {
  type BudgetReconcileStatus,
  resolveBudgetReconcileStatus,
} from "@/lib/captain/budget/budget-reconcile-status-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

/**
 * Reconcile badge status with the same account context as the sheet (S3-16):
 * last-4 tails plus card/Giro kinds (S2-8). Without hints the match is
 * stricter and hides cross-account pairs that share a last-4.
 */
export function useBudgetReconcileStatus(
  transactions: BudgetTransactionRow[],
  accountHints?: BudgetReconcileAccountHints | null,
): BudgetReconcileStatus {
  const keepBothKeys = useBudgetReconcileKeepBothKeys();
  return useMemo(
    () =>
      resolveBudgetReconcileStatus(
        transactions,
        keepBothKeys,
        budgetReconcileContextFromHints(accountHints),
      ),
    [accountHints, keepBothKeys, transactions],
  );
}
