"use client";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetForecastView } from "@/lib/captain/budget/budget-forecast-view-shared";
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
  const viewFlip = useBudgetCopy().forecastGrid.viewFlip;

  return (
    <SegmentedControl<BudgetForecastView>
      size="compact"
      aria-label={viewFlip.ariaGroup}
      className={cn("w-auto shrink-0 captain-segmented--calm", className)}
      value={view}
      options={[
        { value: "focus", label: viewFlip.focusOption },
        { value: "year", label: viewFlip.yearOption },
      ]}
      onChange={onToggle}
    />
  );
}
