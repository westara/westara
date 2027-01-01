"use client";

import { useState } from "react";
import { BudgetCategoryFlowToolbar } from "@/components/captain/budget/budget-category-flow-toolbar";
import { BudgetCategorySummaryTable } from "@/components/captain/budget/budget-category-summary-table";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import {
  BUDGET_CATEGORY_SUMMARY_ID,
  type CategorySummaryFlowFilter,
} from "@/lib/captain/budget/budget-category-summary-shared";
import type { BudgetCategoryBreakdown } from "@/lib/captain/budget/budget-shared";
import type { CategoryBarLens } from "@/lib/captain/budget/budget-spend-hero-shared";
import { BUDGET_PANEL_CLASS } from "@/lib/captain/budget/budget-ui-shared";
import type { SavingsActualParts } from "@/lib/captain/budget/savings-shared";
import { cn } from "@/lib/utils";

type BudgetActualsCategoryPanelProps = {
  year: number;
  yearAll: boolean;
  periodName: string;
  monthShortLabel: string;
  categories: BudgetCategoryBreakdown[];
  categoryFlowFilter: CategorySummaryFlowFilter;
  offPlanOnly: boolean;
  activityCategoryFilter: string | null;
  categoryToolbarCount: number;
  onFlowFilterChange: (flow: CategorySummaryFlowFilter) => void;
  onOffPlanOnlyChange: (value: boolean) => void;
  onSelectCategory: (category: string, flow: BudgetFlow) => void;
  onClearCategory: () => void;
  transferBookingCount: number;
  onToggleTransfer: () => void;
  savingsParts?: SavingsActualParts | null;
  /** Bookings per category and flow. Null when the list is incomplete. */
  bookingCounts?: {
    income: ReadonlyMap<string, number>;
    expense: ReadonlyMap<string, number>;
  } | null;
};

/**
 * One category list for the period: spending first, income folded, transfers
 * as one line. Each row carries an actual-vs-plan bar; the Share lens turns
 * the same bars into "where it went".
 */
export function BudgetActualsCategoryPanel({
  year,
  yearAll,
  periodName,
  monthShortLabel,
  categories,
  categoryFlowFilter,
  offPlanOnly,
  activityCategoryFilter,
  categoryToolbarCount,
  onFlowFilterChange,
  onOffPlanOnlyChange,
  onSelectCategory,
  onClearCategory,
  transferBookingCount,
  onToggleTransfer,
  savingsParts = null,
  bookingCounts = null,
}: BudgetActualsCategoryPanelProps) {
  const summaryCopy = useBudgetCopy().categorySummary;
  const [lens, setLens] = useState<CategoryBarLens>("share");

  return (
    <section
      id={BUDGET_CATEGORY_SUMMARY_ID}
      className={cn(BUDGET_PANEL_CLASS, "scroll-mt-24")}
      aria-labelledby="budget-category-heading"
    >
      <h2 id="budget-category-heading" className="sr-only">
        {yearAll ? summaryCopy.titleYear : summaryCopy.title}
      </h2>
      <BudgetCategoryFlowToolbar
        flowFilter={categoryFlowFilter}
        offPlanOnly={offPlanOnly}
        onFlowFilterChange={onFlowFilterChange}
        onOffPlanOnlyChange={onOffPlanOnlyChange}
        categoryCount={categoryToolbarCount}
        countTitle={summaryCopy.subtitle(periodName, categoryToolbarCount)}
        selectedCategory={activityCategoryFilter}
        onClearCategory={onClearCategory}
        transferBookingCount={transferBookingCount}
        onToggleTransfer={onToggleTransfer}
        layout={
          <div className="ml-auto">
            <SegmentedControl<CategoryBarLens>
              aria-label={summaryCopy.lensAria}
              className="w-auto shrink-0 captain-segmented--calm"
              options={[
                { value: "plan", label: summaryCopy.lensPlan },
                { value: "share", label: summaryCopy.lensShare },
              ]}
              value={lens}
              onChange={setLens}
            />
          </div>
        }
        className="px-0 pb-3 pt-0"
      />

      <BudgetCategorySummaryTable
        categories={categories}
        monthLabel={periodName}
        selectedCategory={activityCategoryFilter}
        onSelectCategory={onSelectCategory}
        onClearCategory={onClearCategory}
        flowFilter={categoryFlowFilter}
        offPlanOnly={offPlanOnly}
        onFlowFilterChange={onFlowFilterChange}
        onOffPlanOnlyChange={onOffPlanOnlyChange}
        hideFlowChrome
        yearAll={yearAll}
        year={year}
        periodShort={monthShortLabel}
        transferBookingCount={transferBookingCount}
        onToggleTransfer={onToggleTransfer}
        savingsParts={savingsParts}
        lens={lens}
        bookingCounts={bookingCounts}
      />
    </section>
  );
}
