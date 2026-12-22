"use client";

import { type ReactNode, useEffect, useMemo, useRef } from "react";

import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useHorizontalScrollHint } from "@/hooks/use-horizontal-scroll-hint";
import {
  BUDGET_SPEND_MONTH_ALL,
  type BudgetSpendMonth,
  isBudgetSpendMonthAll,
} from "@/lib/captain/budget/budget-period-shared";
import {
  BUDGET_FILTER_CHIP_ACTIVE_CLASS,
  BUDGET_FILTER_CHIP_CLASS,
  BUDGET_FILTER_CHIP_GROUP_DIVIDER_CLASS,
  BUDGET_FILTER_CHIP_IDLE_CLASS,
  BUDGET_FILTER_CHIPS_ROW_CLASS,
} from "@/lib/captain/budget/budget-ui-shared";
import { formatMonthShort } from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

type BudgetFiltersPanelProps = {
  year: number;
  month: BudgetSpendMonth;
  years: number[];
  monthsForYear: number[];
  onYearChange: (year: number) => void;
  onMonthChange: (month: BudgetSpendMonth) => void;
};

function BudgetFilterChipsRow({
  children,
  revealToken,
}: {
  children: ReactNode;
  revealToken: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useHorizontalScrollHint(ref, { revealPressed: true, revealToken });
  return (
    <div
      ref={ref}
      className={cn(BUDGET_FILTER_CHIPS_ROW_CLASS, "min-w-0 items-center pb-0")}
    >
      {children}
    </div>
  );
}

export function BudgetFiltersPanel({
  year,
  month,
  years,
  monthsForYear,
  onYearChange,
  onMonthChange,
}: BudgetFiltersPanelProps) {
  const budgetCopy = useBudgetCopy();
  const filters = budgetCopy.periodFilters;
  const formatLocale = useFormatLocale();
  const allMonths = isBudgetSpendMonthAll(month);

  const monthOptions = useMemo(
    () =>
      monthsForYear.map((value) => ({
        value,
        label: formatMonthShort(value, formatLocale),
      })),
    [formatLocale, monthsForYear],
  );

  const periodMonthLabel = allMonths
    ? filters.monthAll
    : (monthOptions.find((option) => option.value === month)?.label ??
      String(month));

  const periodAria = allMonths
    ? filters.periodAriaYearAll(year)
    : filters.periodAria(periodMonthLabel, year);

  const navRef = useRef<HTMLElement>(null);
  // Set after commit so a period click is not lost on the server HTML.
  useEffect(() => {
    navRef.current?.setAttribute("data-budget-period-ready", "");
  }, []);

  // One selection style for both rows: the gold chip. Labels live in the
  // group names; the page scope under the H1 already says the period.
  return (
    <nav
      ref={navRef}
      className="budget-filters-panel flex min-w-0 flex-1 items-center gap-1.5 md:gap-2"
      aria-label={periodAria}
    >
      <fieldset
        aria-label={filters.yearLabel}
        className="m-0 flex min-w-0 shrink-0 items-center gap-1 border-0 p-0 px-0.5 md:gap-2"
      >
        {years.map((optionYear) => (
          <button
            key={optionYear}
            type="button"
            data-budget-period-year={String(optionYear)}
            onClick={() => onYearChange(optionYear)}
            className={cn(
              BUDGET_FILTER_CHIP_CLASS,
              "captain-touch tabular-nums",
              optionYear === year
                ? BUDGET_FILTER_CHIP_ACTIVE_CLASS
                : BUDGET_FILTER_CHIP_IDLE_CLASS,
            )}
            aria-pressed={optionYear === year}
          >
            {optionYear}
          </button>
        ))}
      </fieldset>
      <span className={BUDGET_FILTER_CHIP_GROUP_DIVIDER_CLASS} aria-hidden />
      <fieldset
        aria-label={filters.monthLabel}
        className="m-0 min-w-0 border-0 p-0 min-w-0 flex-1"
      >
        <BudgetFilterChipsRow
          revealToken={`${year}:${month}:${formatLocale}:${monthOptions.map((option) => option.value).join(",")}`}
        >
          <button
            type="button"
            data-budget-period-month="all"
            onClick={() => onMonthChange(BUDGET_SPEND_MONTH_ALL)}
            className={cn(
              BUDGET_FILTER_CHIP_CLASS,
              "captain-touch",
              allMonths
                ? BUDGET_FILTER_CHIP_ACTIVE_CLASS
                : BUDGET_FILTER_CHIP_IDLE_CLASS,
            )}
            aria-pressed={allMonths}
          >
            {filters.monthAll}
          </button>
          <span
            className={BUDGET_FILTER_CHIP_GROUP_DIVIDER_CLASS}
            aria-hidden
          />
          {monthOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              data-budget-period-month={option.value}
              onClick={() => onMonthChange(option.value)}
              className={cn(
                BUDGET_FILTER_CHIP_CLASS,
                "captain-touch",
                !allMonths && month === option.value
                  ? BUDGET_FILTER_CHIP_ACTIVE_CLASS
                  : BUDGET_FILTER_CHIP_IDLE_CLASS,
              )}
              aria-pressed={!allMonths && month === option.value}
            >
              {option.label}
            </button>
          ))}
        </BudgetFilterChipsRow>
      </fieldset>
    </nav>
  );
}
