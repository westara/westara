"use client";

import { ArrowLeftRight, X } from "lucide-react";
import type { ReactNode } from "react";

import { BudgetCategoryIcon } from "@/components/captain/budget/budget-category-icon";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import { BUDGET_ACTUALS_CATEGORY_ICON_STYLE } from "@/lib/captain/budget/budget-category-icons-shared";
import {
  type CategorySummaryFlowFilter,
  isActualsTransferRowSelected,
} from "@/lib/captain/budget/budget-category-summary-shared";
import {
  BUDGET_OFF_PLAN_TOGGLE_ACTIVE_CLASS,
  BUDGET_OFF_PLAN_TOGGLE_CLASS,
} from "@/lib/captain/budget/budget-ui-shared";
import { cn } from "@/lib/utils";

type BudgetCategoryFlowToolbarProps = {
  flowFilter: CategorySummaryFlowFilter;
  offPlanOnly: boolean;
  onFlowFilterChange: (value: CategorySummaryFlowFilter) => void;
  onOffPlanOnlyChange: (value: boolean) => void;
  /** Visible category count (aggregated table or filtered card lines). */
  categoryCount: number;
  /** Quiet title for mobile count (period · n categories). */
  countTitle?: string;
  /** Active category filter (table selection + inbox). */
  selectedCategory?: string | null;
  onClearCategory?: () => void;
  /** Number of account-transfer bookings in the period (0 hides the pill). */
  transferBookingCount?: number;
  onToggleTransfer?: () => void;
  /** Trend / table↔cards (and optional sort-reset). */
  trailing?: ReactNode;
  /** Desktop category layout segment. Hidden by the caller on a phone. */
  layout?: ReactNode;
  className?: string;
};

/**
 * Actuals category chrome: exclusive section, quiet off-plan modifier,
 * removable category scope. View actions sit in `trailing`.
 */
export function BudgetCategoryFlowToolbar({
  flowFilter,
  offPlanOnly,
  onFlowFilterChange,
  onOffPlanOnlyChange,
  categoryCount: _categoryCount,
  countTitle: _countTitle,
  selectedCategory = null,
  onClearCategory,
  transferBookingCount = 0,
  onToggleTransfer,
  trailing,
  layout = null,
  className,
}: BudgetCategoryFlowToolbarProps) {
  const copy = useBudgetCopy();
  const summary = copy.categorySummary;
  const transferSelected = isActualsTransferRowSelected(selectedCategory);
  const transferLabel = copy.categoryLabel(BUDGET_ACCOUNT_TRANSFER_CATEGORY);
  const showTransferPill =
    transferBookingCount > 0 && Boolean(onToggleTransfer);

  return (
    <div className={cn("mb-0 space-y-2 px-0 py-2", className)}>
      <div className="flex min-w-0 flex-col gap-2.5 md:flex-row md:items-center md:justify-between md:gap-x-3">
        <div className="flex min-w-0 flex-1 flex-col gap-2.5 md:flex-row md:flex-wrap md:items-center md:gap-x-3 md:gap-y-2">
          <SegmentedControl
            aria-label={summary.flowFilterAria}
            className="w-auto shrink-0 captain-segmented--calm max-md:w-full"
            options={[
              { value: "all", label: summary.filterAll },
              { value: "income", label: copy.flowLabel("income") },
              { value: "expense", label: copy.flowLabel("expense") },
            ]}
            value={flowFilter}
            onChange={onFlowFilterChange}
          />
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 md:contents">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={offPlanOnly}
                onClick={() => {
                  if (selectedCategory) onClearCategory?.();
                  onOffPlanOnlyChange(!offPlanOnly);
                }}
                className={cn(
                  BUDGET_OFF_PLAN_TOGGLE_CLASS,
                  offPlanOnly && BUDGET_OFF_PLAN_TOGGLE_ACTIVE_CLASS,
                )}
              >
                {offPlanOnly ? (
                  <span
                    className="size-1.5 shrink-0 rounded-full bg-[var(--captain-gold)]"
                    aria-hidden
                  />
                ) : null}
                {summary.filterOffPlanOnly}
              </button>
              {showTransferPill ? (
                <button
                  type="button"
                  aria-pressed={transferSelected}
                  aria-label={
                    transferSelected
                      ? copy.categoryBreakdown.clearCategoryAria(transferLabel)
                      : copy.categoryBreakdown.showCategoryAria(transferLabel)
                  }
                  onClick={() => {
                    if (offPlanOnly) onOffPlanOnlyChange(false);
                    onToggleTransfer?.();
                  }}
                  className={cn(
                    BUDGET_OFF_PLAN_TOGGLE_CLASS,
                    transferSelected && BUDGET_OFF_PLAN_TOGGLE_ACTIVE_CLASS,
                  )}
                >
                  <ArrowLeftRight
                    className={cn(
                      "size-3.5 shrink-0",
                      transferSelected
                        ? "text-[var(--captain-gold)]"
                        : "opacity-65",
                    )}
                    aria-hidden
                  />
                  <span>{transferLabel}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {transferBookingCount}
                  </span>
                </button>
              ) : null}
            </div>
            {layout}
          </div>
        </div>
        {trailing ? (
          <div className="flex h-11 shrink-0 items-center justify-end gap-3 md:h-10">
            {trailing}
          </div>
        ) : null}
      </div>

      {selectedCategory && onClearCategory ? (
        <BudgetCategorySelectionChrome
          category={selectedCategory}
          onClear={onClearCategory}
        />
      ) : null}
    </div>
  );
}

export function BudgetCategorySelectionChrome({
  category,
  onClear,
}: {
  category: string;
  onClear: () => void;
}) {
  const copy = useBudgetCopy();
  const summary = copy.categorySummary;
  const label = copy.categoryLabel(category);

  return (
    <div className="flex min-w-0 items-center">
      <button
        type="button"
        onClick={onClear}
        className="captain-touch inline-flex h-11 items-center gap-1 rounded-md border border-border/50 px-2.5 captain-type-meta text-foreground hover:border-border hover:bg-muted/30 md:h-8"
        aria-label={summary.clearCategoryAria(label)}
      >
        <BudgetCategoryIcon
          category={category}
          style={BUDGET_ACTUALS_CATEGORY_ICON_STYLE}
          className="size-3.5"
        />
        {label}
        <X className="size-3.5 opacity-70" aria-hidden />
      </button>
    </div>
  );
}
