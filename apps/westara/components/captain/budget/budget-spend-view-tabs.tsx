"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import { CaptainViewTabs } from "@/components/captain/captain-view-tabs";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { countBudgetInboxToReview } from "@/lib/captain/budget/budget-inbox-list-shared";
import type { BudgetSpendView } from "@/lib/captain/budget/budget-spend-view-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

/** Categories or bookings. The bookings say how many still need a category. */
export function BudgetSpendViewTabs({
  view,
  onChange,
  transactions,
}: {
  view: BudgetSpendView;
  onChange: (view: BudgetSpendView) => void;
  /** Null while a long year is only loaded in part: no count then. */
  transactions: readonly BudgetTransactionRow[] | null;
}) {
  const t = useTranslations("budget.review");
  const reviewCount = useMemo(
    () => (transactions ? countBudgetInboxToReview(transactions) : 0),
    [transactions],
  );
  const { jumpCategories, jumpBookings } = useBudgetCopy().periodFilters;
  return (
    <CaptainViewTabs<BudgetSpendView>
      value={view}
      onChange={onChange}
      ariaLabel={t("viewAria")}
      testId="budget-spend-view"
      options={[
        { value: "categories", label: jumpCategories },
        {
          value: "bookings",
          label: jumpBookings,
          badge:
            reviewCount > 0
              ? {
                  text: String(reviewCount),
                  label: t("toReviewCount", { count: reviewCount }),
                }
              : null,
        },
      ]}
    />
  );
}
