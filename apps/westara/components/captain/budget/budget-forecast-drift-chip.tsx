"use client";

import { ExplainNumberLink } from "@/components/captain/explain-number-link";
import type { BudgetForecastDriftSnapshot } from "@/lib/captain/budget/budget-forecast-drift-shared";
import { cn } from "@/lib/utils";

type BudgetForecastDriftChipProps = BudgetForecastDriftSnapshot & {
  className?: string;
  compact?: boolean;
};

/** Muted one-liner on the year plan — calm drift signal. */
export function BudgetForecastDriftChip({
  line,
  netVariance,
  expensePlanned,
  periodLabel,
  className,
  compact = false,
}: BudgetForecastDriftChipProps) {
  return (
    <div
      className={cn(
        "budget-forecast-drift-chip-row",
        compact && "budget-forecast-drift-chip-row--compact",
        className,
      )}
      role="status"
    >
      <p className="budget-forecast-drift-chip">{line}</p>
      <ExplainNumberLink
        className={compact ? "budget-forecast-drift-chip__explain" : undefined}
        context={{
          topic: "forecast-drift",
          line,
          netVariance,
          expensePlanned,
          periodLabel,
        }}
      />
    </div>
  );
}
