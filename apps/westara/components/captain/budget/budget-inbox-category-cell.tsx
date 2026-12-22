"use client";

import { BudgetInboxCategoryTile } from "@/components/captain/budget/budget-inbox-split-mark";
import type { BudgetInboxCategoryCell } from "@/lib/captain/budget/budget-split-shared";
import { BUDGET_INBOX_ROW_CATEGORY_CLASS } from "@/lib/captain/budget/budget-ui-shared";
import { cn } from "@/lib/utils";

type BudgetInboxCategoryCellViewProps = {
  cell: BudgetInboxCategoryCell;
  categoryLabel: (category: string) => string;
  partsWhisper: (count: number) => string;
  className?: string;
};

/** Category column: leftover identity.category never renders — whisper only. */
export function BudgetInboxCategoryCellView({
  cell,
  categoryLabel,
  partsWhisper,
  className,
}: BudgetInboxCategoryCellViewProps) {
  if (cell.kind === "whisper") {
    return (
      <span className={cn(BUDGET_INBOX_ROW_CATEGORY_CLASS, className)}>
        <span className="min-w-0 truncate font-medium text-muted-foreground">
          {partsWhisper(cell.partCount)}
        </span>
      </span>
    );
  }
  const label = categoryLabel(cell.category);
  return (
    <span className={cn(BUDGET_INBOX_ROW_CATEGORY_CLASS, className)}>
      <BudgetInboxCategoryTile
        category={cell.category}
        partCount={cell.partCount}
        partsLabel={
          cell.partCount != null ? partsWhisper(cell.partCount) : undefined
        }
      />
      <span className="min-w-0 truncate text-foreground">{label}</span>
    </span>
  );
}
