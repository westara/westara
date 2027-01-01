"use client";

import { X } from "lucide-react";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";

import { BudgetSpendPeriodStepper } from "@/components/captain/budget/budget-spend-period-stepper";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import {
  BUDGET_CATEGORY_SUMMARY_ID,
  BUDGET_TRANSACTIONS_INBOX_ID,
  jumpToActualsBookings,
  jumpToActualsCategorySummary,
} from "@/lib/captain/budget/budget-category-summary-shared";
import type { BudgetSpendMonth } from "@/lib/captain/budget/budget-period-shared";
import {
  type BudgetSpendScrollAnchor,
  budgetSpendScrollAnchor,
  setPendingBudgetSpendScrollAnchor,
  takePendingBudgetSpendScrollAnchor,
} from "@/lib/captain/budget/budget-spend-period-step-shared";
import type { BudgetSpendView } from "@/lib/captain/budget/budget-spend-view-shared";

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

const QUIET_LINK_CLASS =
  "captain-touch inline-flex h-9 shrink-0 items-center rounded-md px-2.5 text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground";

export type BudgetSpendPeriodDockChip = {
  label: string;
  onClear: () => void;
};

type BudgetSpendPeriodDockProps = {
  /** What sits above the dock. The strip shows once it has scrolled away. */
  watchRef: RefObject<HTMLElement | null>;
  year: number;
  month: BudgetSpendMonth;
  years: readonly number[];
  monthsForYear: (year: number) => readonly number[];
  periodLabel: string;
  onPeriodChange: (year: number, month: BudgetSpendMonth) => void;
  chips?: readonly BudgetSpendPeriodDockChip[];
  /** The list shown below, with a way to the other one. Null: only bookings. */
  view?: BudgetSpendView | null;
  onViewChange?: (view: BudgetSpendView) => void;
  /** The hero's answer in one line, shown once the hero is out of sight. */
  summary?: ReactNode;
  /** `data-testid` of the hero the summary stands in for. */
  summaryHeroTestId?: string;
};

function viewportTop(id: string, root: HTMLElement | null): number | null {
  const el = document.getElementById(id);
  // The other list is in the page but not shown, so it has no place in it.
  if (!el || el.getClientRects().length === 0) return null;
  const rootTop = root?.getBoundingClientRect().top ?? 0;
  return el.getBoundingClientRect().top - rootTop;
}

/**
 * Pinned one-line period strip for the long Spend page.
 *
 * A zero-height sticky dock sits at the top of the page body, so nothing moves
 * when the strip appears. The strip is only rendered once the picker under the
 * page title has scrolled away.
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
  view = null,
  onViewChange,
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
    // An empty target takes its gap back with a negative margin.
    const gap = parent
      ? Math.max(
          0,
          (Number.parseFloat(getComputedStyle(parent).rowGap) || 0) +
            (Number.parseFloat(getComputedStyle(target).marginBottom) || 0),
        )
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

  // From the strip the reader is far down: start the other list at its top,
  // once it is the one on the page.
  const switching = useRef(false);
  useEffect(() => {
    if (!switching.current) return;
    switching.current = false;
    if (view === "bookings") jumpToActualsBookings();
    else jumpToActualsCategorySummary();
  }, [view]);

  function switchView(next: BudgetSpendView) {
    switching.current = true;
    onViewChange?.(next);
  }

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
          view={view}
          onViewChange={onViewChange ? switchView : undefined}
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
  view = null,
  onViewChange,
  summary = null,
  summaryHeroTestId,
}: BudgetSpendPeriodStripProps) {
  const filters = useBudgetCopy().periodFilters;
  const heroGone = useHeroScrolledAway(
    summary == null ? undefined : summaryHeroTestId,
  );

  return (
    <nav
      data-budget-spend-period-strip=""
      aria-label={filters.pinnedAria}
      className="budget-spend-period-strip"
    >
      <BudgetSpendPeriodStepper
        year={year}
        month={month}
        years={years}
        monthsForYear={monthsForYear}
        periodLabel={periodLabel}
        onPeriodChange={onPeriodChange}
      />

      {summary != null && heroGone ? summary : null}

      <div className="ml-auto flex min-w-0 items-center gap-1.5">
        {chips.map((chip) => (
          <span
            key={chip.label}
            className="inline-flex min-w-0 items-center gap-0.5 rounded-full bg-[var(--captain-gold)]/12 pl-3 text-sm text-foreground ring-1 ring-inset ring-[var(--captain-gold)]/35"
          >
            <span className="min-w-0 max-w-[9rem] truncate md:max-w-[14rem]">
              {chip.label}
            </span>
            <button
              type="button"
              className="captain-touch inline-flex size-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground md:size-8"
              aria-label={filters.clearFilter(chip.label)}
              onClick={chip.onClear}
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </span>
        ))}
        <span className="hidden items-center md:flex">
          {view && onViewChange ? (
            <button
              type="button"
              className={QUIET_LINK_CLASS}
              onClick={() =>
                onViewChange(view === "bookings" ? "categories" : "bookings")
              }
            >
              {view === "bookings"
                ? filters.jumpCategories
                : filters.jumpBookings}
            </button>
          ) : null}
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
