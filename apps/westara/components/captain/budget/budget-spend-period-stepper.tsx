"use client";

import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  BUDGET_SPEND_MONTH_ALL,
  type BudgetSpendMonth,
  isBudgetSpendMonthAll,
} from "@/lib/captain/budget/budget-period-shared";
import { stepBudgetSpendPeriod } from "@/lib/captain/budget/budget-spend-period-step-shared";
import {
  BUDGET_FILTER_CHIP_ACTIVE_CLASS,
  BUDGET_FILTER_CHIP_CLASS,
  BUDGET_FILTER_CHIP_IDLE_CLASS,
} from "@/lib/captain/budget/budget-ui-shared";
import { formatMonthShort } from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

const STEP_BUTTON_CLASS =
  "captain-touch captain-focus-ring inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-35 md:size-9";

type BudgetSpendPeriodStepperProps = {
  year: number;
  month: BudgetSpendMonth;
  years: readonly number[];
  monthsForYear: (year: number) => readonly number[];
  periodLabel: string;
  onPeriodChange: (year: number, month: BudgetSpendMonth) => void;
  /** `title` sits under the page title, `strip` in the pinned bar. */
  tone?: "title" | "strip";
};

/** The period in one control: a step back, the picker, a step forward. */
export function BudgetSpendPeriodStepper(props: BudgetSpendPeriodStepperProps) {
  const { year, month, years, monthsForYear, periodLabel, onPeriodChange } =
    props;
  const tone = props.tone ?? "strip";
  const filters = useBudgetCopy().periodFilters;
  const yearAll = isBudgetSpendMonthAll(month);
  const prev = stepBudgetSpendPeriod({ year, month }, -1, years, monthsForYear);
  const next = stepBudgetSpendPeriod({ year, month }, 1, years, monthsForYear);

  const rootRef = useRef<HTMLFieldSetElement>(null);
  // Set after commit so a period click is not lost on the server HTML.
  useEffect(() => {
    rootRef.current?.setAttribute("data-budget-period-ready", "");
  }, []);

  return (
    <fieldset
      ref={rootRef}
      aria-label={periodLabel}
      data-budget-period={`${year}-${month}`}
      className={cn(
        "m-0 flex min-w-0 shrink-0 items-center border-0 p-0",
        // The arrow, not its touch area, lines up with the title.
        tone === "title" && "-ml-3.5 md:-ml-2.5",
      )}
    >
      <button
        type="button"
        className={STEP_BUTTON_CLASS}
        aria-label={yearAll ? filters.previousYear : filters.previousMonth}
        disabled={!prev}
        onClick={() => prev && onPeriodChange(prev.year, prev.month)}
      >
        <ChevronLeft className="size-4" aria-hidden />
      </button>
      <PeriodPicker {...props} tone={tone} />
      <button
        type="button"
        className={STEP_BUTTON_CLASS}
        aria-label={yearAll ? filters.nextYear : filters.nextMonth}
        disabled={!next}
        onClick={() => next && onPeriodChange(next.year, next.month)}
      >
        <ChevronRight className="size-4" aria-hidden />
      </button>
    </fieldset>
  );
}

function PeriodPicker({
  year,
  month,
  years,
  monthsForYear,
  periodLabel,
  onPeriodChange,
  tone,
}: BudgetSpendPeriodStepperProps) {
  const filters = useBudgetCopy().periodFilters;
  const formatLocale = useFormatLocale();
  const [open, setOpen] = useState(false);
  // Year is a draft until a month is picked, so switching years in the
  // picker does not reload the page and close it.
  const [draftYear, setDraftYear] = useState(year);
  const available = new Set(monthsForYear(draftYear));
  const sortedYears = [...years].sort((a, b) => b - a);

  function pick(nextMonth: BudgetSpendMonth) {
    setOpen(false);
    onPeriodChange(draftYear, nextMonth);
  }

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) setDraftYear(year);
        setOpen(nextOpen);
      }}
    >
      <PopoverTrigger
        type="button"
        aria-label={filters.changePeriod(periodLabel)}
        data-testid="budget-period-trigger"
        className={cn(
          "captain-touch captain-focus-ring inline-flex h-11 min-w-0 items-center gap-1.5 rounded-full px-2 transition-colors hover:bg-muted/60 md:h-9",
          tone === "title"
            ? "text-base font-semibold text-[var(--captain-gold)] md:text-[0.9375rem]"
            : "text-sm font-medium text-foreground",
        )}
      >
        <span className="truncate">{periodLabel}</span>
        <ChevronDown
          className="size-3.5 shrink-0 text-muted-foreground"
          aria-hidden
        />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        className="w-72 space-y-3 p-3"
      >
        {sortedYears.length > 1 ? (
          <fieldset
            aria-label={filters.yearLabel}
            className="m-0 min-w-0 border-0 p-0 flex flex-wrap gap-1.5"
          >
            {sortedYears.map((optionYear) => (
              <button
                key={optionYear}
                type="button"
                className={cn(
                  BUDGET_FILTER_CHIP_CLASS,
                  "captain-touch tabular-nums",
                  optionYear === draftYear
                    ? BUDGET_FILTER_CHIP_ACTIVE_CLASS
                    : BUDGET_FILTER_CHIP_IDLE_CLASS,
                )}
                data-budget-period-year={String(optionYear)}
                aria-pressed={optionYear === draftYear}
                onClick={() => setDraftYear(optionYear)}
              >
                {optionYear}
              </button>
            ))}
          </fieldset>
        ) : null}
        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            className={cn(
              BUDGET_FILTER_CHIP_CLASS,
              "captain-touch col-span-4",
              isBudgetSpendMonthAll(month) && draftYear === year
                ? BUDGET_FILTER_CHIP_ACTIVE_CLASS
                : BUDGET_FILTER_CHIP_IDLE_CLASS,
            )}
            data-budget-period-month="all"
            aria-pressed={isBudgetSpendMonthAll(month) && draftYear === year}
            onClick={() => pick(BUDGET_SPEND_MONTH_ALL)}
          >
            {filters.monthAllLong}
          </button>
          {Array.from({ length: 12 }, (_, index) => index + 1).map((value) => {
            const active = draftYear === year && month === value;
            return (
              <button
                key={value}
                type="button"
                disabled={!available.has(value)}
                className={cn(
                  BUDGET_FILTER_CHIP_CLASS,
                  "captain-touch disabled:pointer-events-none disabled:opacity-35",
                  active
                    ? BUDGET_FILTER_CHIP_ACTIVE_CLASS
                    : BUDGET_FILTER_CHIP_IDLE_CLASS,
                )}
                data-budget-period-month={value}
                aria-pressed={active}
                onClick={() => pick(value)}
              >
                {formatMonthShort(value, formatLocale)}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
