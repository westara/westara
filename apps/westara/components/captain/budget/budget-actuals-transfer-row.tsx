"use client";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { TableCell, TableRow } from "@/components/ui/table";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import {
  type CategorySummaryFlowFilter,
  isActualsTransferRowSelected,
  shouldShowActualsTransferRow,
} from "@/lib/captain/budget/budget-category-summary-shared";
import {
  BUDGET_CATEGORY_FILTER_MUTED_CLASS,
  BUDGET_CATEGORY_FILTER_SELECTED_ROW_CLASS,
  BUDGET_CATEGORY_MOBILE_ROW_CLASS,
  BUDGET_ROW_BASE_CLASS,
} from "@/lib/captain/budget/budget-ui-shared";
import { cn } from "@/lib/utils";

type BudgetActualsTransferRowProps = {
  count: number;
  flowFilter: CategorySummaryFlowFilter;
  offPlanOnly: boolean;
  selectedCategory?: string | null;
  onToggle: () => void;
};

export function actualsTransferRowVisible(
  props: Pick<
    BudgetActualsTransferRowProps,
    "count" | "flowFilter" | "offPlanOnly"
  >,
): boolean {
  return shouldShowActualsTransferRow(props);
}

function useTransferRowCopy(
  selectedCategory: string | null | undefined,
  count: number,
) {
  const copy = useBudgetCopy();
  const label = copy.categoryLabel(BUDGET_ACCOUNT_TRANSFER_CATEGORY);
  const selected = isActualsTransferRowSelected(selectedCategory);
  const countLabel = copy.categorySummary.transferBookingCount(count);
  const ariaLabel = selected
    ? copy.categoryBreakdown.clearCategoryAria(label)
    : copy.categoryBreakdown.showCategoryAria(label);
  return { copy, label, selected, countLabel, ariaLabel };
}

export function BudgetActualsTransferTableRow({
  count,
  flowFilter,
  offPlanOnly,
  selectedCategory = null,
  onToggle,
  separated,
}: BudgetActualsTransferRowProps & { separated: boolean }) {
  const { copy, label, selected, countLabel, ariaLabel } = useTransferRowCopy(
    selectedCategory,
    count,
  );
  if (!actualsTransferRowVisible({ count, flowFilter, offPlanOnly })) {
    return null;
  }
  const muted = Boolean(selectedCategory) && !selected;

  return (
    <>
      {separated ? (
        <TableRow className="hover:bg-transparent" aria-hidden>
          <TableCell
            colSpan={4}
            className="border-t border-border/20 p-0 pt-6"
          />
        </TableRow>
      ) : null}
      <TableRow
        className={cn(
          BUDGET_ROW_BASE_CLASS,
          "cursor-pointer",
          selected && BUDGET_CATEGORY_FILTER_SELECTED_ROW_CLASS,
          muted && BUDGET_CATEGORY_FILTER_MUTED_CLASS,
        )}
        data-selected={selected || undefined}
        tabIndex={0}
        aria-selected={selected}
        aria-label={ariaLabel}
        onClick={onToggle}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onToggle();
          }
        }}
      >
        <TableCell className="py-2 pr-6">
          <div className="flex min-w-0 items-center gap-2">
            <BudgetCategoryTile category={BUDGET_ACCOUNT_TRANSFER_CATEGORY} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium text-foreground">
                <span className="line-clamp-1">{label}</span>
                {selected ? (
                  <span className="rounded-full bg-[var(--captain-gold)]/18 px-1.5 py-px captain-type-meta font-medium tracking-wide text-[var(--captain-gold)]">
                    {copy.categoryBreakdown.filterActiveBadge}
                  </span>
                ) : null}
              </span>
              <span className="captain-type-meta text-muted-foreground/65">
                {countLabel}
              </span>
            </div>
          </div>
        </TableCell>
        <TableCell />
        <TableCell />
        <TableCell />
      </TableRow>
    </>
  );
}

export function BudgetActualsTransferListRow({
  count,
  flowFilter,
  offPlanOnly,
  selectedCategory = null,
  onToggle,
}: BudgetActualsTransferRowProps) {
  const { label, selected, countLabel, ariaLabel } = useTransferRowCopy(
    selectedCategory,
    count,
  );
  if (!actualsTransferRowVisible({ count, flowFilter, offPlanOnly })) {
    return null;
  }
  const muted = Boolean(selectedCategory) && !selected;

  return (
    <li>
      <button
        type="button"
        className={cn(
          BUDGET_CATEGORY_MOBILE_ROW_CLASS,
          selected && BUDGET_CATEGORY_FILTER_SELECTED_ROW_CLASS,
          muted && BUDGET_CATEGORY_FILTER_MUTED_CLASS,
        )}
        data-selected={selected || undefined}
        aria-pressed={selected}
        aria-label={ariaLabel}
        onClick={onToggle}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <BudgetCategoryTile category={BUDGET_ACCOUNT_TRANSFER_CATEGORY} />
          <div className="min-w-0 flex-1">
            <p className="captain-type-meta text-muted-foreground/65">
              {countLabel}
            </p>
            <p className="mt-1 truncate text-base font-medium leading-snug">
              {label}
            </p>
          </div>
        </div>
      </button>
    </li>
  );
}
