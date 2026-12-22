import { forecastNowColumnClass } from "@/lib/captain/budget/budget-forecast-view-shared";
import { BUDGET_FORECAST_MONEY_CELL_CLASS } from "@/lib/captain/budget/budget-ui-shared";

import { cn } from "@/lib/utils";

export function amountClass(
  value: number,
  month: number,
  highlightMonth: number | undefined,
  showNowBand: boolean,
) {
  if (value === 0) return "text-muted-foreground/45 font-normal";
  const isNow = showNowBand && highlightMonth === month;
  if (showNowBand && highlightMonth != null && !isNow) {
    return "text-muted-foreground/70 font-normal";
  }
  return "text-foreground font-medium";
}

/** Net line — crimson when the month plans a shortfall. */
export function netSurplusAmountClass(value: number) {
  if (value === 0) return "text-muted-foreground/50";
  return value < 0 ? "text-[var(--captain-crimson)]" : "text-foreground";
}

export function monthBodyClassName(
  month: number,
  highlightMonth: number | undefined,
  showNowBand: boolean,
  isFocusView: boolean,
): string {
  return cn(
    BUDGET_FORECAST_MONEY_CELL_CLASS,
    // Focus view is wider (3 months) but amounts stay single-line + tooltip meta.
    isFocusView ? "min-w-[5.5rem]" : "min-w-[4.25rem]",
    forecastNowColumnClass(month, highlightMonth, showNowBand),
  );
}
