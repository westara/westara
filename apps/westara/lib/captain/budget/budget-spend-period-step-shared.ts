import {
  BUDGET_SPEND_MONTH_ALL,
  type BudgetSpendMonth,
} from "@/lib/captain/budget/budget-period-shared";

export type BudgetSpendPeriodValue = {
  year: number;
  month: BudgetSpendMonth;
};

export type BudgetSpendStepDirection = -1 | 1;

/**
 * Next or previous Spend period for the pinned period strip.
 *
 * A month steps to the nearest month with data in that direction, crossing
 * into the next year that has months. "All" steps whole years. Returns null at
 * either end so the button can be disabled.
 */
export function stepBudgetSpendPeriod(
  current: BudgetSpendPeriodValue,
  direction: BudgetSpendStepDirection,
  years: readonly number[],
  monthsForYear: (year: number) => readonly number[],
): BudgetSpendPeriodValue | null {
  const sortedYears = [...new Set(years)].sort((a, b) => a - b);
  const yearsAhead =
    direction === 1
      ? sortedYears.filter((year) => year > current.year)
      : sortedYears.filter((year) => year < current.year).reverse();

  if (current.month === BUDGET_SPEND_MONTH_ALL) {
    const nextYear = yearsAhead[0];
    return nextYear == null
      ? null
      : { year: nextYear, month: BUDGET_SPEND_MONTH_ALL };
  }

  const month = current.month;
  const sameYear = [...monthsForYear(current.year)]
    .filter((value) => (direction === 1 ? value > month : value < month))
    .sort((a, b) => (direction === 1 ? a - b : b - a));
  if (sameYear[0] != null) {
    return { year: current.year, month: sameYear[0] };
  }

  for (const year of yearsAhead) {
    const months = [...monthsForYear(year)].sort((a, b) => a - b);
    if (months.length === 0) continue;
    const pick = direction === 1 ? months[0] : months[months.length - 1];
    if (pick != null) return { year, month: pick };
  }
  return null;
}

/** Section the reader is in when the period changes from the pinned strip. */
export type BudgetSpendScrollAnchor = "categories" | "bookings";

/**
 * Pick the section whose top has passed the reading line. Tops and the line
 * are relative to the scroll viewport.
 */
export function budgetSpendScrollAnchor(
  tops: { categories: number | null; bookings: number | null },
  readingLine: number,
): BudgetSpendScrollAnchor | null {
  if (tops.bookings != null && tops.bookings <= readingLine) return "bookings";
  if (tops.categories != null && tops.categories <= readingLine) {
    return "categories";
  }
  return null;
}

let pendingAnchor: BudgetSpendScrollAnchor | null = null;

/** Remember the section before a period change remounts the page. */
export function setPendingBudgetSpendScrollAnchor(
  anchor: BudgetSpendScrollAnchor | null,
): void {
  pendingAnchor = anchor;
}

/** Read and clear the section to restore after the remount. */
export function takePendingBudgetSpendScrollAnchor(): BudgetSpendScrollAnchor | null {
  const anchor = pendingAnchor;
  pendingAnchor = null;
  return anchor;
}
