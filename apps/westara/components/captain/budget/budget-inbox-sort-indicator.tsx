"use client";

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { BudgetInboxSortColumn } from "@/lib/captain/budget/budget-inbox-list-shared";

export type SortColumn = BudgetInboxSortColumn;

export function SortIndicator({
  column,
  activeColumn,
  isDesc,
}: {
  column: SortColumn;
  activeColumn: SortColumn;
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
