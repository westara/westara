"use client";

import { ArrowLeftRight } from "lucide-react";

import { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetForecastView } from "@/lib/captain/budget/budget-forecast-view-shared";
import { toggleBudgetForecastView } from "@/lib/captain/budget/budget-forecast-view-shared";
import { cn } from "@/lib/utils";

type BudgetForecastViewFlipProps = {
  view: BudgetForecastView;
  onToggle: (view: BudgetForecastView) => void;
  className?: string;
};

export function BudgetForecastViewFlip({
  view,
  onToggle,
  className,
}: BudgetForecastViewFlipProps) {
  const budgetCopy = useBudgetCopy();

  return (
    <button
      type="button"
      className={cn(
        "captain-focus-ring captain-touch inline-flex min-h-11 shrink-0 items-center gap-1 rounded-sm px-1 md:min-h-0 md:py-0.5",
        "captain-type-meta text-muted-foreground/80 transition-colors",
        "hover:text-foreground hover:underline hover:decoration-muted-foreground/35 hover:underline-offset-2",
        className,
      )}
      aria-label={budgetCopy.forecastGrid.viewFlip.ariaLabel(view)}
      onClick={() => onToggle(toggleBudgetForecastView(view))}
    >
      <span>{budgetCopy.forecastGrid.viewFlip.label(view)}</span>
      <ArrowLeftRight className="size-3 shrink-0 opacity-55" aria-hidden />
    </button>
  );
}
