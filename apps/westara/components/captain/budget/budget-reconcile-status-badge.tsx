"use client";

import { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetReconcileStatus } from "@/lib/captain/budget/budget-reconcile-status-shared";
import { cn } from "@/lib/utils";

type BudgetReconcileStatusBadgeProps = {
  status: BudgetReconcileStatus;
  onReview: () => void;
  className?: string;
};

/** Header whisper next to ⋯ — count only, tap opens duplicate review. */
export function BudgetReconcileStatusBadge({
  status,
  onReview,
  className,
}: BudgetReconcileStatusBadgeProps) {
  const spend = useBudgetCopy().spendPage;

  if (status.state === "all_clear") {
    return null;
  }

  return (
    <button
      type="button"
      className={cn(
        "captain-touch captain-focus-ring captain-type-meta inline-flex h-11 min-h-11 items-center px-1.5 sm:h-10 sm:min-h-10",
        "text-muted-foreground underline-offset-2 hover:text-foreground hover:underline",
        className,
      )}
      onClick={onReview}
      data-testid="budget-spend-duplicates-whisper"
    >
      {spend.duplicatesWhisper(status.matchPairCount)}
    </button>
  );
}
