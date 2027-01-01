"use client";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { BudgetForecastSparkline } from "@/components/captain/budget/budget-forecast-sparkline";
import { ForecastCategoryTooltipPanel } from "@/components/captain/budget/budget-forecast-tooltip";
import { Tooltip, TooltipTrigger } from "@/components/ui/tooltip";
import { useBudgetCopy } from "@/hooks/use-budget-copy";

import {
  buildCategoryTooltip,
  type ForecastLineRef,
} from "@/lib/captain/budget/budget-forecast-cell-shared";
import { cn } from "@/lib/utils";

type BudgetForecastCategoryCellProps = {
  line: ForecastLineRef;
  /** January–December plan amounts. Omitted hides the sparkline. */
  sparkValues?: readonly number[];
  /** Zero-based month to mark on the sparkline. */
  sparkMarkIndex?: number;
  onSelect?: () => void;
  personLabel?: string | null;
};

export function BudgetForecastCategoryCell({
  line,
  sparkValues,
  sparkMarkIndex,
  onSelect,
  personLabel,
}: BudgetForecastCategoryCellProps) {
  const budgetCopy = useBudgetCopy();
  const tooltip = buildCategoryTooltip(line, budgetCopy.forecastCell, {
    includeAction: Boolean(onSelect),
  });
  const categoryLabel = budgetCopy.categoryLabel(line.category);
  const person = personLabel?.trim() || null;

  const showTooltip = Boolean(tooltip.hint || tooltip.action);

  return (
    <div className="flex min-w-0 items-center gap-2">
      <Tooltip disabled={!showTooltip}>
        <TooltipTrigger
          type="button"
          className={cn(
            "flex min-h-11 min-w-0 flex-1 items-center gap-1.5 rounded-sm text-left font-medium transition-colors md:min-h-0",
            "hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35",
            onSelect ? "cursor-pointer" : "cursor-default",
          )}
          aria-label={[categoryLabel, person, tooltip.hint]
            .filter(Boolean)
            .join(" · ")}
          onClick={onSelect}
        >
          <BudgetCategoryTile category={line.category} flow={line.flow} />
          <span className="line-clamp-2 text-base leading-snug sm:text-sm">
            {categoryLabel}
            {person ? (
              <span className="font-normal text-muted-foreground">
                {" "}
                · {person}
              </span>
            ) : null}
          </span>
        </TooltipTrigger>
        {showTooltip ? <ForecastCategoryTooltipPanel model={tooltip} /> : null}
      </Tooltip>
      {sparkValues && sparkValues.length > 0 ? (
        <BudgetForecastSparkline
          values={sparkValues}
          markIndex={sparkMarkIndex}
          width={52}
          height={16}
        />
      ) : null}
    </div>
  );
}
