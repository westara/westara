"use client";

import { ForecastAmountTooltipPanel } from "@/components/captain/budget/budget-forecast-tooltip";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import {
  buildForecastAmountTooltip,
  type ForecastLineRef,
  forecastAmountTooltipHasExtra,
  forecastCellHasNotes,
} from "@/lib/captain/budget/budget-forecast-cell-shared";
import type { ForecastCellMeta } from "@/lib/captain/budget/budget-shared";
import { cn } from "@/lib/utils";

type BudgetForecastAmountCellProps = {
  year: number;
  month: number;
  line: ForecastLineRef;
  amount: number;
  meta?: ForecastCellMeta;
  formatted: string;
  valueClassName?: string;
  isActive?: boolean;
  isCurrentMonth?: boolean;
  onSelect: () => void;
  className?: string;
};

export function BudgetForecastAmountCell({
  year,
  month,
  line,
  amount,
  meta,
  formatted,
  valueClassName,
  isActive,
  isCurrentMonth,
  onSelect,
  className,
}: BudgetForecastAmountCellProps) {
  const forecastCell = useBudgetCopy().forecastCell;
  const tooltip = buildForecastAmountTooltip({
    year,
    month,
    line,
    amount,
    meta,
    copy: forecastCell,
  });
  const hasNotes = forecastCellHasNotes(meta);
  const showTooltip = forecastAmountTooltipHasExtra(tooltip);
  const isEmpty = amount <= 0;
  const ariaLabel = [
    tooltip.period,
    line.category,
    isEmpty ? forecastCell.ariaNothingPlanned : formatted,
    tooltip.notes,
    hasNotes && !tooltip.notes ? forecastCell.ariaHasNotes : null,
    tooltip.action,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Tooltip disabled={!showTooltip}>
      <TooltipTrigger
        type="button"
        className={cn(
          // Full-width flex so every month column pins amounts to the same
          // right edge (shrink-wrapped inline-flex left numbers “floating”).
          "budget-forecast-cell group/cell relative flex w-full min-h-9 items-center justify-end rounded-sm px-1.5 py-1.5 transition-colors",
          className,
          "cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35",
          "hover:bg-foreground/[0.045]",
          !isEmpty &&
            "hover:underline hover:decoration-dotted hover:decoration-muted-foreground/35 hover:underline-offset-2",
          isActive &&
            "bg-[var(--captain-gold)]/[0.07] ring-1 ring-[var(--captain-gold)]/25",
          isCurrentMonth && !isActive && "bg-muted/10",
          isEmpty && "text-muted-foreground/45",
          valueClassName,
        )}
        aria-label={ariaLabel}
        onClick={(event) => {
          event.stopPropagation();
          onSelect();
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            event.stopPropagation();
            onSelect();
          }
        }}
      >
        {hasNotes ? (
          <span
            className="absolute right-1 top-1 size-1 rounded-full bg-[var(--captain-gold)]/30 opacity-0 transition-opacity group-hover/cell:opacity-100 group-focus-visible/cell:opacity-100"
            aria-hidden
          />
        ) : null}
        <span className="relative block w-full text-right font-mono text-sm tabular-nums tracking-tight">
          {isEmpty ? (
            <span className="inline-grid place-items-center">
              <span className="col-start-1 row-start-1 transition-opacity group-hover/cell:opacity-0 group-focus-visible/cell:opacity-0">
                —
              </span>
              <span
                aria-hidden
                className="col-start-1 row-start-1 font-sans text-sm font-semibold text-[var(--captain-gold)] opacity-0 transition-opacity group-hover/cell:opacity-100 group-focus-visible/cell:opacity-100"
              >
                +
              </span>
            </span>
          ) : (
            <FormattedAmount text={formatted} />
          )}
        </span>
      </TooltipTrigger>
      {showTooltip ? <ForecastAmountTooltipPanel model={tooltip} /> : null}
    </Tooltip>
  );
}
