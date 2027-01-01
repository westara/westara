"use client";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import { cn } from "@/lib/utils";

type BudgetInboxSplitMarkProps = {
  partCount: number;
  label: string;
  className?: string;
};

/** Tiny sibling count on the category tile — no extra column. */
export function BudgetInboxSplitMark({
  partCount,
  label,
  className,
}: BudgetInboxSplitMarkProps) {
  return (
    <span
      role="img"
      className={cn(
        "pointer-events-none absolute right-0 top-0 z-[1] flex h-3.5 min-w-3.5 translate-x-[15%] -translate-y-[15%] items-center justify-center rounded-full bg-background px-0.5 font-mono text-[0.625rem] font-semibold leading-none tabular-nums text-muted-foreground ring-1 ring-border/60",
        className,
      )}
      title={label}
      aria-label={label}
      data-testid="budget-inbox-split-mark"
    >
      {partCount}
    </span>
  );
}

type BudgetInboxCategoryTileProps = {
  category: string;
  flow?: BudgetFlow;
  partCount?: number;
  partsLabel?: string;
};

export function BudgetInboxCategoryTile({
  category,
  flow,
  partCount,
  partsLabel,
}: BudgetInboxCategoryTileProps) {
  return (
    <span className="relative inline-flex shrink-0">
      <BudgetCategoryTile category={category} flow={flow} />
      {partCount != null && partsLabel ? (
        <BudgetInboxSplitMark partCount={partCount} label={partsLabel} />
      ) : null}
    </span>
  );
}
