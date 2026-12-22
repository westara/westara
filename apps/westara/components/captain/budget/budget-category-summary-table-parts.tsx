import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { ReactNode } from "react";

import type {
  CategorySummaryFlowFilter,
  CategorySummaryRow,
  CategorySummarySortColumn,
} from "@/lib/captain/budget/budget-category-summary-shared";
import type { BudgetCategoryBreakdown } from "@/lib/captain/budget/budget-shared";
import type { CategoryBarLens } from "@/lib/captain/budget/budget-spend-hero-shared";
import type { SavingsActualParts } from "@/lib/captain/budget/savings-shared";

export type BudgetCategorySummaryTableProps = {
  categories: BudgetCategoryBreakdown[];
  monthLabel: string;
  selectedCategory?: string | null;
  onSelectCategory?: (
    category: string,
    flow: CategorySummaryRow["flow"],
  ) => void;
  onClearCategory?: () => void;
  /**
   * Optional quiet actions (trend / card view) when this panel owns the
   * flow toolbar. Prefer shared `BudgetCategoryFlowToolbar` in the parent.
   */
  headerActions?: ReactNode;
  /** Controlled flow filter (shared with card view). */
  flowFilter?: CategorySummaryFlowFilter;
  offPlanOnly?: boolean;
  onFlowFilterChange?: (value: CategorySummaryFlowFilter) => void;
  onOffPlanOnlyChange?: (value: boolean) => void;
  /**
   * When true, flow chips live in the parent toolbar — only selection chrome
   * and sort-reset stay here.
   */
  hideFlowChrome?: boolean;
  /** Year-All: section copy says “this year”, not “this month”. */
  yearAll?: boolean;
  /** Calendar year for “Einnahmen in 2026”. */
  year?: number;
  /** Short month token matching Buchungen (“Aug”), ignored when yearAll. */
  periodShort?: string;
  /** Inbox-visible Kontotransfer bookings in the period. */
  transferBookingCount?: number;
  onToggleTransfer?: () => void;
  /** Display-only Sparen Ist. Section totals stay on stored actuals. */
  savingsParts?: SavingsActualParts | null;
  /** What each row's bar measures. */
  lens?: CategoryBarLens;
  /** Bookings per category and flow. Null when the list is incomplete. */
  bookingCounts?: {
    income: ReadonlyMap<string, number>;
    expense: ReadonlyMap<string, number>;
  } | null;
};

export function SortIndicator({
  column,
  activeColumn,
  isDesc,
}: {
  column: CategorySummarySortColumn;
  activeColumn: CategorySummarySortColumn;
  isDesc: boolean;
}) {
  if (activeColumn !== column) {
    return (
      <ArrowUpDown
        className="ml-1 size-3 opacity-0 transition-opacity group-hover:opacity-30"
        aria-hidden
      />
    );
  }
  return isDesc ? (
    <ArrowDown className="ml-1 size-3" aria-hidden />
  ) : (
    <ArrowUp className="ml-1 size-3" aria-hidden />
  );
}
