"use client";

import { ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { type ReactNode, type RefObject, useEffect, useState } from "react";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  BUDGET_CATEGORY_SUMMARY_ID,
  BUDGET_TRANSACTIONS_INBOX_ID,
  jumpToActualsBookings,
  jumpToActualsCategorySummary,
} from "@/lib/captain/budget/budget-category-summary-shared";
import {
  BUDGET_SPEND_MONTH_ALL,
  type BudgetSpendMonth,
  isBudgetSpendMonthAll,
} from "@/lib/captain/budget/budget-period-shared";
import {
  type BudgetSpendScrollAnchor,
  budgetSpendScrollAnchor,
  setPendingBudgetSpendScrollAnchor,
  stepBudgetSpendPeriod,
  takePendingBudgetSpendScrollAnchor,
} from "@/lib/captain/budget/budget-spend-period-step-shared";
import {
  BUDGET_FILTER_CHIP_ACTIVE_CLASS,
  BUDGET_FILTER_CHIP_CLASS,
  BUDGET_FILTER_CHIP_IDLE_CLASS,
} from "@/lib/captain/budget/budget-ui-shared";
import { formatMonthShort } from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

/** The app scrolls inside `<main id="main-content">`, not the window. */
const CAPTAIN_MAIN_SCROLL_ID = "main-content";

/**
 * A section counts as "being read" once its top is above this share of the
 * view. Anchors land with their scroll margin, below the strip itself.
 */
const BUDGET_SPEND_READING_LINE = 1 / 3;

const ANCHOR_TARGET_ID: Record<BudgetSpendScrollAnchor, string> = {
  categories: BUDGET_CATEGORY_SUMMARY_ID,
  bookings: BUDGET_TRANSACTIONS_INBOX_ID,
};

const STEP_BUTTON_CLASS =
  "captain-touch inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground disabled:pointer-events-none disabled:opacity-35 md:size-9";

const QUIET_LINK_CLASS =
  "captain-touch inline-flex h-9 shrink-0 items-center rounded-md px-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground";

export type BudgetSpendPeriodDockChip = {
  label: string;
  onClear: () => void;
};

type BudgetSpendPeriodDockProps = {
  /** The full period filter. The strip shows once it has scrolled away. */
  watchRef: RefObject<HTMLElement | null>;
  year: number;
  month: BudgetSpendMonth;
  years: readonly number[];
  monthsForYear: (year: number) => readonly number[];
  periodLabel: string;
  onPeriodChange: (year: number, month: BudgetSpendMonth) => void;
  chips?: readonly BudgetSpendPeriodDockChip[];
  /** Categories exist on the page (hidden when scoped to one account). */
  showCategoriesJump?: boolean;
  /** The hero's answer in one line, shown once the hero is out of sight. */
  summary?: ReactNode;
  /** `data-testid` of the hero the summary stands in for. */
  summaryHeroTestId?: string;
};

function viewportTop(id: string, root: HTMLElement | null): number | null {
  const el = document.getElementById(id);
  if (!el) return null;
  const rootTop = root?.getBoundingClientRect().top ?? 0;
  return el.getBoundingClientRect().top - rootTop;
}

/**
 * Pinned one-line period strip for the long Spend page.
 *
 * A zero-height sticky dock sits right after the full filter, so nothing moves
 * when the strip appears. The strip is not rendered while the full filter is
 * on screen, which keeps one set of period controls in the tab order.
 */
export function BudgetSpendPeriodDock({
  watchRef,
  year,
  month,
  years,
  monthsForYear,
  periodLabel,
  onPeriodChange,
  chips = [],
  showCategoriesJump = true,
  summary = null,
  summaryHeroTestId,
}: BudgetSpendPeriodDockProps) {
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    const target = watchRef.current;
    if (!target || typeof IntersectionObserver === "undefined") return;
    const root = document.getElementById(CAPTAIN_MAIN_SCROLL_ID);
    // The dock sits one flex gap below the filter and only sticks once that gap
    // has scrolled away too. Grow the root upward by the gap so the strip shows
    // exactly when the dock is stuck, not over the next section.
    const parent = target.parentElement;
    const gap = parent
      ? Number.parseFloat(getComputedStyle(parent).rowGap) || 0
      : 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        const rootTop = entry.rootBounds?.top ?? 0;
        setPinned(
          !entry.isIntersecting && entry.boundingClientRect.bottom <= rootTop,
        );
      },
      { root, rootMargin: `${Math.round(gap)}px 0px 0px 0px` },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [watchRef]);

  // A period change remounts the page. Put the reader back in their section.
  useEffect(() => {
    const anchor = takePendingBudgetSpendScrollAnchor();
    if (!anchor) return;
    const el = document.getElementById(ANCHOR_TARGET_ID[anchor]);
    el?.scrollIntoView({ block: "start" });
  }, []);

  function changePeriod(nextYear: number, nextMonth: BudgetSpendMonth) {
    if (nextYear === year && nextMonth === month) return;
    const root = document.getElementById(CAPTAIN_MAIN_SCROLL_ID);
    const viewHeight = root?.clientHeight ?? window.innerHeight;
    setPendingBudgetSpendScrollAnchor(
      budgetSpendScrollAnchor(
        {
          categories: viewportTop(BUDGET_CATEGORY_SUMMARY_ID, root),
          bookings: viewportTop(BUDGET_TRANSACTIONS_INBOX_ID, root),
        },
        viewHeight * BUDGET_SPEND_READING_LINE,
      ),
    );
    onPeriodChange(nextYear, nextMonth);
  }

  return (
    <div className="budget-spend-period-dock">
      {pinned ? (
        <BudgetSpendPeriodStrip
          year={year}
          month={month}
          years={years}
          monthsForYear={monthsForYear}
          periodLabel={periodLabel}
          onPeriodChange={changePeriod}
          chips={chips}
          showCategoriesJump={showCategoriesJump}
          summary={summary}
          summaryHeroTestId={summaryHeroTestId}
        />
      ) : null}
    </div>
  );
}

type BudgetSpendPeriodStripProps = Omit<BudgetSpendPeriodDockProps, "watchRef">;

function BudgetSpendPeriodStrip({
  year,
  month,
  years,
  monthsForYear,
  periodLabel,
  onPeriodChange,
  chips = [],
  showCategoriesJump = true,
  summary = null,
  summaryHeroTestId,
}: BudgetSpendPeriodStripProps) {
  const filters = useBudgetCopy().periodFilters;
  const heroGone = useHeroScrolledAway(
    summary == null ? undefined : summaryHeroTestId,
  );
  const yearAll = isBudgetSpendMonthAll(month);
  const prev = stepBudgetSpendPeriod({ year, month }, -1, years, monthsForYear);
  const next = stepBudgetSpendPeriod({ year, month }, 1, years, monthsForYear);

  return (
    <nav
      data-budget-spend-period-strip=""
      aria-label={filters.pinnedAria}
      className="budget-spend-period-strip"
    >
      <div className="flex shrink-0 items-center">
        <button
          type="button"
          className={STEP_BUTTON_CLASS}
          aria-label={yearAll ? filters.previousYear : filters.previousMonth}
          disabled={!prev}
          onClick={() => prev && onPeriodChange(prev.year, prev.month)}
        >
          <ChevronLeft className="size-4" aria-hidden />
        </button>
        <BudgetSpendPeriodPicker
          year={year}
          month={month}
          years={years}
          monthsForYear={monthsForYear}
          periodLabel={periodLabel}
          onPeriodChange={onPeriodChange}
        />
        <button
          type="button"
          className={STEP_BUTTON_CLASS}
          aria-label={yearAll ? filters.nextYear : filters.nextMonth}
          disabled={!next}
          onClick={() => next && onPeriodChange(next.year, next.month)}
        >
          <ChevronRight className="size-4" aria-hidden />
        </button>
      </div>

      {summary != null && heroGone ? summary : null}

      <div className="ml-auto flex min-w-0 items-center gap-1.5">
        {chips.map((chip) => (
          <span
            key={chip.label}
            className="inline-flex min-w-0 items-center gap-0.5 rounded-md bg-[var(--captain-gold)]/12 pl-2.5 text-sm text-foreground ring-1 ring-inset ring-[var(--captain-gold)]/35"
          >
            <span className="min-w-0 max-w-[9rem] truncate md:max-w-[14rem]">
              {chip.label}
            </span>
            <button
              type="button"
              className="captain-touch inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground md:size-8"
              aria-label={filters.clearFilter(chip.label)}
              onClick={chip.onClear}
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </span>
        ))}
        <span className="hidden items-center md:flex">
          {showCategoriesJump ? (
            <button
              type="button"
              className={QUIET_LINK_CLASS}
              onClick={jumpToActualsCategorySummary}
            >
              {filters.jumpCategories}
            </button>
          ) : null}
          <button
            type="button"
            className={QUIET_LINK_CLASS}
            onClick={jumpToActualsBookings}
          >
            {filters.jumpBookings}
          </button>
        </span>
      </div>
    </nav>
  );
}

/** True once the hero has scrolled above the strip. No hero, no summary. */
function useHeroScrolledAway(testId: string | undefined): boolean {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!testId || typeof IntersectionObserver === "undefined") return;
    const hero = document.querySelector(`[data-testid="${testId}"]`);
    if (!hero) return;
    const root = document.getElementById(CAPTAIN_MAIN_SCROLL_ID);
    // Shrink the root by the strip so a hero hidden behind it counts as gone.
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        const rootTop = entry.rootBounds?.top ?? 0;
        setGone(
          !entry.isIntersecting && entry.boundingClientRect.bottom <= rootTop,
        );
      },
      { root, rootMargin: "-64px 0px 0px 0px" },
    );
    observer.observe(hero);
    return () => observer.disconnect();
  }, [testId]);
  return gone;
}

type BudgetSpendPeriodPickerProps = Pick<
  BudgetSpendPeriodStripProps,
  | "year"
  | "month"
  | "years"
  | "monthsForYear"
  | "periodLabel"
  | "onPeriodChange"
>;

function BudgetSpendPeriodPicker({
  year,
  month,
  years,
  monthsForYear,
  periodLabel,
  onPeriodChange,
}: BudgetSpendPeriodPickerProps) {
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
        className="captain-touch inline-flex h-11 min-w-0 items-center gap-1.5 rounded-md px-2 text-sm font-medium text-foreground transition-colors hover:bg-muted/60 md:h-9"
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
