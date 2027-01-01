"use client";

import { BudgetCategoryIndexCaption } from "@/components/captain/budget/budget-category-index-meta";
import { BudgetCategoryRowBar } from "@/components/captain/budget/budget-category-row-bar";
import {
  actualAmountClass,
  savingsLineOf,
  sectionTotalActualClass,
  varianceClass,
} from "@/components/captain/budget/budget-category-summary-paint";
import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { BudgetSavingsActualAmount } from "@/components/captain/budget/budget-savings-actual-amount";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import type {
  CategorySummaryFlowFilter,
  CategorySummaryRow,
} from "@/lib/captain/budget/budget-category-summary-shared";
import { isActualsCategoryRowSelected } from "@/lib/captain/budget/budget-category-summary-shared";
import type { CategoryBarGeometry } from "@/lib/captain/budget/budget-spend-hero-shared";
import {
  BUDGET_CATEGORY_FILTER_MUTED_CLASS,
  BUDGET_CATEGORY_FILTER_SELECTED_ROW_CLASS,
  BUDGET_CATEGORY_INDEX_LIST_CLASS,
  BUDGET_CATEGORY_MOBILE_ROW_CLASS,
  BUDGET_FORECAST_SUBTOTAL_BAND_CLASS,
} from "@/lib/captain/budget/budget-ui-shared";
import type { SavingsActualParts } from "@/lib/captain/budget/savings-shared";
import { cn } from "@/lib/utils";

type BudgetCategorySummaryMobileListProps = {
  rows: CategorySummaryRow[];
  flow: "income" | "expense";
  totals: { actual: number; variance: number };
  totalsLabel: string;
  savingsParts?: SavingsActualParts | null;
  selectedCategory?: string | null;
  flowFilter: CategorySummaryFlowFilter;
  categoryLabel: (category: string) => string;
  clearCategoryAria: (category: string) => string;
  showCategoryAria: (category: string) => string;
  rowSubtitleFor: (row: CategorySummaryRow) => { text: string; title?: string };
  progressColumn: string;
  rowTotalAria: (category: string) => string;
  savingsTip: (view: ReturnType<typeof savingsLineOf>) => string | null;
  flowActual: (amount: number, flow: "income" | "expense") => string;
  money: (amount: number) => string;
  signed: (amount: number) => string;
  onActivate: (category: string, flow: "income" | "expense") => void;
  /** Actual-vs-plan (or share) bar under the name. */
  barFor?: (row: CategorySummaryRow) => CategoryBarGeometry | null;
};

export function BudgetCategorySummaryMobileList({
  rows,
  flow,
  totals,
  totalsLabel,
  savingsParts = null,
  selectedCategory,
  flowFilter,
  categoryLabel,
  clearCategoryAria,
  showCategoryAria,
  rowSubtitleFor,
  progressColumn,
  rowTotalAria,
  savingsTip,
  flowActual,
  money,
  signed,
  onActivate,
  barFor,
}: BudgetCategorySummaryMobileListProps) {
  if (rows.length === 0) return null;
  return (
    <ul className={BUDGET_CATEGORY_INDEX_LIST_CLASS}>
      {rows.map((row) => {
        const view = savingsLineOf(row, savingsParts);
        const categoryName = categoryLabel(row.category);
        const selected = isActualsCategoryRowSelected(
          selectedCategory,
          flowFilter,
          row,
        );
        const subtitle = rowSubtitleFor(row);
        const bar = barFor?.(row) ?? null;
        return (
          <li key={row.key}>
            <div
              className={cn(
                BUDGET_CATEGORY_MOBILE_ROW_CLASS,
                "relative",
                selected && BUDGET_CATEGORY_FILTER_SELECTED_ROW_CLASS,
                Boolean(selectedCategory) &&
                  !selected &&
                  BUDGET_CATEGORY_FILTER_MUTED_CLASS,
              )}
              data-selected={selected || undefined}
            >
              {/* Covers the row; the savings tip stays a button of its own. */}
              <button
                type="button"
                className="captain-focus-ring absolute inset-0"
                aria-pressed={selected}
                aria-label={
                  selected
                    ? clearCategoryAria(categoryName)
                    : showCategoryAria(categoryName)
                }
                onClick={() => onActivate(row.category, row.flow)}
              />
              <div className="pointer-events-none relative flex min-w-0 items-start gap-3">
                <BudgetCategoryTile
                  category={row.category}
                  flow={row.flow}
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-baseline gap-3">
                    <p
                      className={cn(
                        "min-w-0 flex-1 truncate text-base leading-snug",
                        view.actual === 0
                          ? "font-normal text-muted-foreground"
                          : "font-semibold",
                      )}
                    >
                      {categoryName}
                    </p>
                    <p
                      className={cn(
                        "shrink-0 font-mono text-base font-semibold tabular-nums tracking-tight",
                        actualAmountClass(view.actual, row.flow),
                      )}
                      title={rowTotalAria(categoryName)}
                    >
                      <BudgetSavingsActualAmount
                        text={flowActual(view.actual, row.flow)}
                        tip={savingsTip(view)}
                      />
                    </p>
                  </div>
                  {bar ? (
                    <BudgetCategoryRowBar
                      bar={bar}
                      quiet={row.flow === "income" || view.actual === 0}
                      className="mt-2"
                    />
                  ) : null}
                  <div className="mt-1.5">
                    <BudgetCategoryIndexCaption
                      classification={subtitle.text}
                      spentPct={view.spentPct}
                      flow={row.flow}
                      planOffSuffix={progressColumn}
                      title={subtitle.title}
                    />
                  </div>
                </div>
              </div>
            </div>
          </li>
        );
      })}
      <li>
        <p
          className={cn(
            BUDGET_FORECAST_SUBTOTAL_BAND_CLASS,
            "flex justify-between gap-2 px-3.5 py-2.5 captain-type-meta font-medium tabular-nums text-muted-foreground",
          )}
        >
          <span>{totalsLabel}</span>
          <span
            className={cn(
              "font-mono text-sm font-semibold tracking-tight",
              sectionTotalActualClass(totals.actual, flow),
            )}
          >
            <FormattedAmount text={flowActual(totals.actual, flow)} />
            <span
              className={cn(
                "font-normal",
                varianceClass(totals.variance, flow, totals.actual),
              )}
            >
              {" · "}
              <FormattedAmount
                text={
                  totals.variance === 0 ? money(0) : signed(totals.variance)
                }
              />
            </span>
          </span>
        </p>
      </li>
    </ul>
  );
}
