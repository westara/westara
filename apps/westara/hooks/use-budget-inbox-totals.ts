"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import type { useBudgetCopy } from "@/hooks/use-budget-copy";
import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";
import { budgetInboxSignedTotal } from "@/lib/captain/budget/budget-inbox-list-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

/** The line under the title and the sum at the end of the bookings. */
export function useBudgetInboxTotals({
  rows,
  category,
  spend,
  signed,
  review,
  partial,
}: {
  rows: readonly BudgetTransactionRow[];
  category: string | null | undefined;
  spend: ReturnType<typeof useBudgetCopy>["spendPage"];
  signed: (amount: number) => string;
  review: {
    active: boolean;
    kept: ReadonlyMap<string, BudgetTransactionRow>;
  };
  partial: boolean;
}) {
  const t = useTranslations("budget.review");
  const includeTransfers = isBudgetAccountTransferCategory(category ?? "");
  const { total, excludedTransferCount } = useMemo(
    () => budgetInboxSignedTotal(rows, { includeTransfers }),
    [includeTransfers, rows],
  );
  const open = useMemo(
    () => rows.filter((row) => !review.kept.has(row.id)),
    [review.kept, rows],
  );
  const sumTransferNote =
    excludedTransferCount > 0
      ? spend.tableSumExclTransfers(excludedTransferCount)
      : null;
  const listed = spend.transactionsLiveSummary(rows.length, signed(total));
  const liveSummary =
    review.active && !partial
      ? open.length === 0
        ? t("doneBody")
        : `${t("summary", { count: open.length })} · ${signed(budgetInboxSignedTotal(open, { includeTransfers }).total)}`
      : sumTransferNote
        ? `${listed} · ${sumTransferNote}`
        : listed;
  return {
    sumTransferNote,
    liveSummary,
    sumFormatted: signed(total),
    sumAmountClass:
      total === 0
        ? "text-muted-foreground"
        : total > 0
          ? "text-[var(--captain-gold)]/85"
          : "text-[var(--captain-crimson)]/85",
  };
}
