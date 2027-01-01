"use client";

import { useFormatLocale } from "@/hooks/use-format-locale";
import { forecastNowHeaderClass } from "@/lib/captain/budget/budget-forecast-view-shared";
import { monthLabel } from "@/lib/captain/budget/budget-shared";
import { cn } from "@/lib/utils";

type BudgetForecastMonthHeaderProps = {
  month: number;
  highlightMonth?: number;
  showNowBand: boolean;
  /** Localized “now” / “Jetzt” — never hardcode English. */
  nowLabel: string;
};

export function BudgetForecastMonthHeader({
  month,
  highlightMonth,
  showNowBand,
  nowLabel,
}: BudgetForecastMonthHeaderProps) {
  const formatLocale = useFormatLocale();
  const isNow =
    showNowBand && highlightMonth != null && month === highlightMonth;

  return (
    <div className="flex w-full flex-col items-end gap-0.5 px-1.5 py-1">
      <span className="w-full text-right">
        {monthLabel(month, formatLocale)}
      </span>
      {isNow ? (
        <span className="captain-type-chrome w-full text-right font-medium text-[var(--captain-gold)]/75">
          {nowLabel}
        </span>
      ) : null}
    </div>
  );
}

export function forecastMonthHeadClassName(
  month: number,
  highlightMonth: number | undefined,
  showNowBand: boolean,
  isFocusView: boolean,
): string {
  return cn(
    // Match money cells: zero outer pad; label inset via inner div so €
    // columns share one right edge under the month name.
    "captain-type-label p-0 text-right align-middle font-medium text-muted-foreground",
    isFocusView ? "min-w-[5.5rem]" : "min-w-[4.25rem]",
    forecastNowHeaderClass(month, highlightMonth, showNowBand),
  );
}
