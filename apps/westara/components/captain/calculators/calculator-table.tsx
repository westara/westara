"use client";

import { type ReactNode, useId, useState } from "react";

import { calculatorTableFoldedCount } from "@/lib/captain/calculators/calculator-table-shared";
import { REPORTS_SUMMARY_TABLE_SHELL_CLASS } from "@/lib/captain/reports/reports-ui-shared";
import { cn } from "@/lib/utils";

export type CalculatorTableColumn = {
  id: string;
  label: string;
  /** Numbers align right; the first column stays left. */
  numeric?: boolean;
};

export type CalculatorTableRow = {
  id: string;
  cells: Record<string, ReactNode>;
  /** Quiet highlight for the row that matches the captain's entry. */
  emphasis?: boolean;
};

export type CalculatorTableFold = {
  /** Button text while folded, e.g. "Show all 25 years". */
  showAll: string;
  showLess: string;
};

/**
 * Small read-only table for calculator schedules. Scrolls sideways on a
 * phone instead of shrinking the money below its floor.
 */
export function CalculatorTable({
  caption,
  columns,
  rows,
  testId,
  minWidthClass = "min-w-[32rem]",
  fold,
}: {
  caption: string;
  columns: readonly CalculatorTableColumn[];
  rows: readonly CalculatorTableRow[];
  testId: string;
  /** Width below which the table scrolls sideways. */
  minWidthClass?: string;
  /** Fold rows past the first ten (or the last highlighted row) behind a show-all button. */
  fold?: CalculatorTableFold;
}) {
  const tableId = useId();
  const [expanded, setExpanded] = useState(false);
  const foldedCount =
    fold != null
      ? calculatorTableFoldedCount(
          rows.length,
          rows.findLastIndex((row) => row.emphasis),
        )
      : null;
  const foldable = foldedCount != null;
  const visible =
    foldedCount != null && !expanded ? rows.slice(0, foldedCount) : rows;
  return (
    <div className={REPORTS_SUMMARY_TABLE_SHELL_CLASS} data-testid={testId}>
      <table id={tableId} className={cn("w-full text-sm", minWidthClass)}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="captain-type-label text-left text-muted-foreground">
            {columns.map((column) => (
              <th
                key={column.id}
                scope="col"
                className={cn("px-4 py-3", column.numeric && "text-right")}
              >
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.map((row) => (
            <tr
              key={row.id}
              className={cn(
                "border-t border-border/30",
                row.emphasis && "bg-[var(--captain-gold)]/5",
              )}
            >
              {columns.map((column, index) => {
                const Cell = index === 0 ? "th" : "td";
                return (
                  <Cell
                    key={column.id}
                    scope={index === 0 ? "row" : undefined}
                    className={cn(
                      "px-4 py-2.5 text-left",
                      row.emphasis ? "font-medium" : "font-normal",
                      column.numeric &&
                        "text-right font-mono tabular-nums text-foreground",
                    )}
                  >
                    {row.cells[column.id]}
                  </Cell>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {foldable && fold ? (
        <button
          type="button"
          aria-controls={tableId}
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
          className="captain-focus-ring captain-type-meta flex h-11 w-full items-center justify-center border-t border-border/30 text-muted-foreground transition-colors duration-[var(--duration-captain-whisper)] hover:text-foreground md:h-10"
          data-testid={`${testId}-fold`}
        >
          {expanded ? fold.showLess : fold.showAll}
        </button>
      ) : null}
    </div>
  );
}
