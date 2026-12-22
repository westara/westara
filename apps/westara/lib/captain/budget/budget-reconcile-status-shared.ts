/** Client-safe Actuals reconcile status — calm trust indicator. */

import {
  BUDGET_RECONCILE_KEEP_BOTH_EMPTY_KEYS,
  filterBudgetReconcileKeepBothPairs,
} from "@/lib/captain/budget/budget-reconcile-keep-both-shared";
import {
  type BudgetReconcileMatchContext,
  buildBudgetReconcilePairs,
  countUnclearedImported,
} from "@/lib/captain/budget/budget-reconcile-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import {
  EN_FAMILY_WEALTH_COPY_EXPORT,
  formatFamilyWealthMessage,
} from "@/lib/captain/core/family-wealth-copy-shared";

export type BudgetReconcileStatus =
  | { state: "all_clear" }
  | {
      state: "needs_review";
      unclearedCount: number;
      matchPairCount: number;
    };

export function resolveBudgetReconcileStatus(
  rows: BudgetTransactionRow[],
  keepBothKeys: ReadonlySet<string> = BUDGET_RECONCILE_KEEP_BOTH_EMPTY_KEYS,
  context?: BudgetReconcileMatchContext,
): BudgetReconcileStatus {
  // Only surface a "needs review" state when we have *actual suggested duplicate pairs*.
  // Raw imported transactions are not a problem by themselves — they are valid actuals data.
  // Showing a count of "uncleared imports" when there are no duplicates to act on is noise.
  // Keep-both lookalikes stay in the book; they are not reviewable duplicates.
  const pairs = filterBudgetReconcileKeepBothPairs(
    buildBudgetReconcilePairs(rows, context),
    keepBothKeys,
  );
  const matchPairCount = pairs.length;

  if (matchPairCount <= 0) {
    return { state: "all_clear" };
  }

  const unclearedCount = countUnclearedImported(rows);
  return {
    state: "needs_review",
    unclearedCount,
    matchPairCount,
  };
}

export function budgetReconcileStatusLine(
  status: BudgetReconcileStatus,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
): string {
  if (status.state === "all_clear") {
    return copy.reconcileAllClear;
  }

  // When we show this, matchPairCount is > 0. Lead with the actionable number (duplicates/pairs),
  // not the raw import count. This directly addresses the "why show 168 if nothing is actionable" problem.
  const count = status.matchPairCount;
  const template =
    count === 1
      ? copy.reconcileUnclearedSingular
      : copy.reconcileUnclearedPlural;
  return formatFamilyWealthMessage(template, {
    count,
  });
}

export function budgetReconcileStatusReviewCta(
  _status: Extract<BudgetReconcileStatus, { state: "needs_review" }>,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
): string {
  return copy.reconcileReviewCta;
}

/**
 * Only auto-open the reconcile sheet from a `?reconcile=1` URL parameter when
 * actionable duplicate matches actually exist. Manual opens (header whisper or
 * overflow menu) always open regardless of match count.
 */
export function shouldOpenBudgetReconcileSheet(input: {
  manualOpen: boolean;
  requestedByUrl: boolean;
  dismissed: boolean;
  status: BudgetReconcileStatus;
}): boolean {
  if (input.manualOpen) return true;
  if (!input.requestedByUrl || input.dismissed) return false;
  return input.status.state === "needs_review";
}
