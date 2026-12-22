/**
 * Pure helpers for the Actuals category summary table.
 * Collapses multi-line plan entries into one row per category for calm review.
 */

import { largestRemainderPercents } from "@/lib/captain/bridge/treasury-shared";
import {
  type BudgetFlow,
  isBudgetAccountTransferCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import { isBudgetTransactionRollupEntry } from "@/lib/captain/budget/budget-rollup-shared";
import type { BudgetCategoryBreakdown } from "@/lib/captain/budget/budget-shared";
import { spendProgressPct } from "@/lib/captain/budget/budget-shared";

/**
 * Visual fill for the of-plan bar (0–100).
 * No plan (spentPct null) → empty bar — never imply 100% just because actual > 0.
 */
export function budgetCategoryPlanMeterPct(
  spentPct: number | null | undefined,
): number {
  if (spentPct == null || !Number.isFinite(spentPct)) return 0;
  return Math.min(100, Math.max(0, spentPct));
}

/** Color the of-plan meter only when the row is actually over plan. */
export type BudgetCategoryPlanMeterTone =
  | "muted"
  | "over-income"
  | "over-expense";

/**
 * On-plan (including 100%) stays muted so a wall of gold 100% bars
 * cannot be read as composition / share of Ist.
 */
export function budgetCategoryPlanMeterTone(
  spentPct: number | null | undefined,
  flow: BudgetFlow,
): BudgetCategoryPlanMeterTone {
  if (spentPct == null || !Number.isFinite(spentPct) || spentPct <= 100) {
    return "muted";
  }
  return flow === "income" ? "over-income" : "over-expense";
}

/** Short plan-% whisper for mobile cards (no “vs plan” essay). */
export function budgetCategoryPlanPctLabel(
  spentPct: number | null | undefined,
): string | null {
  if (spentPct == null || !Number.isFinite(spentPct)) return null;
  return `${Math.round(spentPct)}\u00a0%`;
}

/**
 * Of-plan figure for index captions. Hide rounded 100% so a wall of
 * “100%” cannot be read as share of Ist. Null when there is no plan.
 */
export function budgetCategoryOffPlanPct(
  spentPct: number | null | undefined,
): number | null {
  if (spentPct == null || !Number.isFinite(spentPct)) return null;
  const rounded = Math.round(spentPct);
  if (rounded === 100) return null;
  return rounded;
}

export type CategorySummaryFlowFilter = "all" | "income" | "expense";

export type CategorySummarySortColumn =
  | "category"
  | "planned"
  | "actual"
  | "variance"
  | "sharePct";

export type CategorySummaryRow = {
  /** Stable key for React lists — category + flow. */
  key: string;
  category: string;
  flow: BudgetFlow;
  planned: number;
  actual: number;
  variance: number;
  /** Share of month actual for this flow (0–100). */
  sharePct: number;
  /** Actual as % of planned; null when planned is zero. */
  spentPct: number | null;
  /** How many breakdown rows were folded (plan + auto-rollup). */
  lineCount: number;
  /** Non-rollup plan lines folded into this row. */
  planLineCount: number;
  /** Distinct months represented in the fold. 1 when month is unknown. */
  monthCount: number;
};

export type CategorySummarySectionTotals = {
  planned: number;
  actual: number;
  variance: number;
  /** Actual as % of planned; null when planned is zero. */
  spentPct: number | null;
};

function isPlanLine(row: BudgetCategoryBreakdown): boolean {
  return !isBudgetTransactionRollupEntry(row);
}

/** Collapse multi-line plan entries into one scannable row per category. */
export function aggregateCategorySummary(
  breakdown: BudgetCategoryBreakdown[],
): CategorySummaryRow[] {
  const buckets = new Map<
    string,
    {
      category: string;
      flow: BudgetFlow;
      planned: number;
      actual: number;
      lineCount: number;
      planLineCount: number;
      months: Set<number>;
    }
  >();

  for (const row of breakdown) {
    const key = `${row.flow}:${row.category}`;
    const existing = buckets.get(key);
    const plan = isPlanLine(row);
    if (existing) {
      existing.planned += row.planned;
      existing.actual += row.actual;
      existing.lineCount += 1;
      if (plan) existing.planLineCount += 1;
      if (typeof row.month === "number") existing.months.add(row.month);
    } else {
      buckets.set(key, {
        category: row.category,
        flow: row.flow,
        planned: row.planned,
        actual: row.actual,
        lineCount: 1,
        planLineCount: plan ? 1 : 0,
        months:
          typeof row.month === "number" ? new Set([row.month]) : new Set(),
      });
    }
  }

  const rows = [...buckets.values()];
  const shareByKey = new Map<string, number>();
  for (const flow of ["income", "expense"] as const) {
    const group = rows.filter((row) => row.flow === flow);
    const shares = largestRemainderPercents(
      group.map((row) => row.actual),
      1,
    );
    group.forEach((row, index) => {
      shareByKey.set(`${row.flow}:${row.category}`, shares[index] ?? 0);
    });
  }

  return rows.map((row) => {
    const sharePct = shareByKey.get(`${row.flow}:${row.category}`) ?? 0;
    return {
      key: `${row.flow}:${row.category}`,
      category: row.category,
      flow: row.flow,
      planned: row.planned,
      actual: row.actual,
      variance: row.actual - row.planned,
      sharePct,
      spentPct: spendProgressPct(row.actual, row.planned),
      lineCount: row.lineCount,
      planLineCount: row.planLineCount,
      monthCount: row.months.size > 0 ? row.months.size : 1,
    };
  });
}

/**
 * Extra plan-line whisper for Actuals category rows.
 * Hidden when the fold spans months (year-all) or there is only one plan line.
 * Plan + auto-rollup in the same month is the normal pair — not extra.
 */
export function categorySummaryPlanLinesHint(
  row: Pick<CategorySummaryRow, "planLineCount" | "monthCount">,
): number | null {
  if (row.monthCount > 1) return null;
  if (row.planLineCount <= 1) return null;
  return row.planLineCount;
}

/**
 * Category chapter title — “{flow} by category · {month|year}”.
 * Distinct from Buchungen (“{flow} in {month}”) so mobile lists read as totals.
 */
export function budgetActualsFlowChapterTitle(options: {
  flowLabel: string;
  yearAll: boolean;
  monthShortLabel: string;
  year: number;
  titleMonth: (scope: string, month: string) => string;
  titleYear: (scope: string, year: number) => string;
}): string {
  if (options.yearAll) {
    return options.titleYear(options.flowLabel, options.year);
  }
  return options.titleMonth(options.flowLabel, options.monthShortLabel);
}

/**
 * One scannable card/row per category+flow (sums planned/actual).
 * Prefer a non-rollup plan line for entryKind so cards do not inherit
 * pooled-tx markers. Used for Actuals card gallery (always) and Year-All.
 */
export function collapseBudgetCategoryBreakdown(
  breakdown: BudgetCategoryBreakdown[],
): BudgetCategoryBreakdown[] {
  const summary = aggregateCategorySummary(breakdown);
  return summary.map((row) => {
    const candidates = breakdown.filter(
      (b) => b.category === row.category && b.flow === row.flow,
    );
    const sample =
      candidates.find((b) => !isBudgetTransactionRollupEntry(b)) ??
      candidates[0] ??
      null;
    return {
      id: sample?.id ?? row.key,
      category: row.category,
      flow: row.flow,
      entryKind: sample?.entryKind ?? "variable",
      recurrence: sample?.recurrence ?? null,
      planned: row.planned,
      actual: row.actual,
      variance: row.variance,
      sharePct: row.sharePct,
      spentPct: row.spentPct,
      // Do not carry rollup notes — collapsed cards are category totals.
      notes: null,
    };
  });
}

export function sectionTotals(
  rows: CategorySummaryRow[],
): CategorySummarySectionTotals {
  const planned = rows.reduce((sum, r) => sum + r.planned, 0);
  const actual = rows.reduce((sum, r) => sum + r.actual, 0);
  return {
    planned,
    actual,
    variance: actual - planned,
    spentPct: spendProgressPct(actual, planned),
  };
}

/**
 * Categories that need attention vs plan:
 * - expenses over plan (actual > planned)
 * - income short of plan (actual < planned)
 */
export function isPlanVsActualOffPlan(
  flow: BudgetFlow,
  planned: number,
  actual: number,
): boolean {
  if (planned <= 0) {
    // Unplanned expense actual is noise-worthy; unplanned income is fine.
    return flow === "expense" && actual > 0;
  }
  if (flow === "expense") return actual > planned;
  return actual < planned;
}

export function isCategoryOffPlan(row: CategorySummaryRow): boolean {
  return isPlanVsActualOffPlan(row.flow, row.planned, row.actual);
}

/**
 * Clicking the same category+flow again clears the drill-down.
 * Other / Account transfer exist on both flows — name alone is not enough.
 */
export function nextActualsCategoryFlowFilter(
  current: {
    category: string | null;
    flow: CategorySummaryFlowFilter;
  },
  picked: { category: string; flow: BudgetFlow },
): { category: string | null; flow: CategorySummaryFlowFilter } {
  if (current.category === picked.category && current.flow === picked.flow) {
    return { category: null, flow: "all" };
  }
  return { category: picked.category, flow: picked.flow };
}

/**
 * Alle / Einnahmen / Ausgaben is a different slice — drop the category chip
 * so Auswahl cannot sit on a flow that no longer contains it.
 */
export function nextSpendFilterOnFlowChange(
  current: {
    category: string | null;
    flow: CategorySummaryFlowFilter;
  },
  nextFlow: CategorySummaryFlowFilter,
): { category: string | null; flow: CategorySummaryFlowFilter } {
  if (nextFlow === current.flow) return current;
  return { category: null, flow: nextFlow };
}

/**
 * Kontotransfer is not an income or expense chapter. While that category is
 * selected, the segment stays on Alle so the booking list is not emptied.
 */
export function actualsFlowBesideTransferCategory(
  category: string | null | undefined,
  flow: CategorySummaryFlowFilter,
): CategorySummaryFlowFilter {
  if (category && isBudgetAccountTransferCategory(category)) return "all";
  return flow;
}

/** The transfer row is a footer of Alle, never a budget chapter. */
export function shouldShowActualsTransferRow(options: {
  flowFilter: CategorySummaryFlowFilter;
  offPlanOnly: boolean;
  count: number;
}): boolean {
  return (
    options.flowFilter === "all" && !options.offPlanOnly && options.count > 0
  );
}

export function isActualsTransferRowSelected(
  selectedCategory: string | null | undefined,
): boolean {
  return Boolean(
    selectedCategory && isBudgetAccountTransferCategory(selectedCategory),
  );
}

/** Rein / Raus KPI: tap again to return to Alle. */
export function nextActualsFlowFromKpi(
  current: CategorySummaryFlowFilter,
  tapped: "income" | "expense",
): CategorySummaryFlowFilter {
  return current === tapped ? "all" : tapped;
}

export type ActualsCategoryBrowseItem = {
  category: string;
  flow: BudgetFlow;
};

/**
 * Prev/next in a category list (wraps). Needs 2+ items and a current match.
 * Other income / Other expense stay distinct.
 */
export function adjacentActualsCategories(
  items: readonly ActualsCategoryBrowseItem[],
  current: ActualsCategoryBrowseItem | null,
): {
  prev: ActualsCategoryBrowseItem | null;
  next: ActualsCategoryBrowseItem | null;
} {
  if (!current || items.length < 2) {
    return { prev: null, next: null };
  }
  const index = items.findIndex(
    (item) => item.category === current.category && item.flow === current.flow,
  );
  if (index < 0) return { prev: null, next: null };
  return {
    prev: items[(index - 1 + items.length) % items.length] ?? null,
    next: items[(index + 1) % items.length] ?? null,
  };
}

/** Highlight only the matching flow when Other exists on both sides. */
export function isActualsCategoryRowSelected(
  selectedCategory: string | null | undefined,
  selectedFlow: CategorySummaryFlowFilter,
  row: { category: string; flow: BudgetFlow },
): boolean {
  if (!selectedCategory || selectedCategory !== row.category) return false;
  if (selectedFlow === "all") return true;
  return selectedFlow === row.flow;
}

export function filterCategorySummaryRows(
  rows: CategorySummaryRow[],
  options: {
    flowFilter: CategorySummaryFlowFilter;
    categoryLabel: (category: string) => string;
    /** When true, only rows off plan (expense over / income under). */
    offPlanOnly?: boolean;
  },
): CategorySummaryRow[] {
  return rows.filter((row) => {
    if (options.flowFilter !== "all" && row.flow !== options.flowFilter) {
      return false;
    }
    if (options.offPlanOnly && !isCategoryOffPlan(row)) {
      return false;
    }
    return true;
  });
}

/**
 * Same flow / off-plan filters for category cards (line-level breakdown).
 * Table view aggregates first; cards keep multi-line plan rows.
 */
export function filterBudgetCategoryBreakdown(
  rows: readonly BudgetCategoryBreakdown[],
  options: {
    flowFilter: CategorySummaryFlowFilter;
    offPlanOnly?: boolean;
  },
): BudgetCategoryBreakdown[] {
  return rows.filter((row) => {
    if (options.flowFilter !== "all" && row.flow !== options.flowFilter) {
      return false;
    }
    if (
      options.offPlanOnly &&
      !isPlanVsActualOffPlan(row.flow, row.planned, row.actual)
    ) {
      return false;
    }
    return true;
  });
}

/**
 * Card view keeps only categories with logged actuals. Empty tiles become
 * a single “without actuals” whisper under the chapter.
 */
export function partitionBudgetCategoriesByActual<T extends { actual: number }>(
  rows: readonly T[],
): { withActual: T[]; withoutCount: number } {
  const withActual: T[] = [];
  let withoutCount = 0;
  for (const row of rows) {
    if (row.actual > 0) withActual.push(row);
    else withoutCount += 1;
  }
  return { withActual, withoutCount };
}

/**
 * Table view folds categories that are planned but have no bookings in the
 * period. A pinned row (the active category filter) always stays visible.
 */
export function splitCategorySummaryRowsByBooking<T>(
  rows: readonly T[],
  actualOf: (row: T) => number,
  isPinned: (row: T) => boolean = () => false,
): { booked: T[]; unbooked: T[] } {
  const booked: T[] = [];
  const unbooked: T[] = [];
  for (const row of rows) {
    if (actualOf(row) !== 0 || isPinned(row)) booked.push(row);
    else unbooked.push(row);
  }
  return { booked, unbooked };
}

export const BUDGET_TRANSACTIONS_INBOX_ID = "budget-transactions-inbox";
export const BUDGET_CATEGORY_SUMMARY_ID = "budget-category-summary";
export const ACTUALS_FLOW_JUMP_ATTR = "data-actuals-flow-jump";
export const ACTUALS_FLOW_JUMP_MS = 480;

export function actualsFlowJumpScrollBehavior(
  prefersReducedMotion: boolean,
): ScrollBehavior {
  return prefersReducedMotion ? "auto" : "smooth";
}

function jumpToActualsTarget(id: string): void {
  if (typeof document === "undefined") return;
  const reduced =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const el = document.getElementById(id);
  if (!el) return;
  requestAnimationFrame(() => {
    el.scrollIntoView({
      behavior: actualsFlowJumpScrollBehavior(reduced),
      block: "start",
    });
    if (reduced) return;
    el.removeAttribute(ACTUALS_FLOW_JUMP_ATTR);
    void el.offsetWidth;
    el.setAttribute(ACTUALS_FLOW_JUMP_ATTR, "");
    window.setTimeout(() => {
      el.removeAttribute(ACTUALS_FLOW_JUMP_ATTR);
    }, ACTUALS_FLOW_JUMP_MS);
  });
}

/** Scroll the category table into view after a Rein / Raus KPI tap. */
export function jumpToActualsCategorySummary(): void {
  jumpToActualsTarget(BUDGET_CATEGORY_SUMMARY_ID);
}

/** Scroll bookings into view after a Top spend / Top income KPI tap. */
export function jumpToActualsBookings(): void {
  jumpToActualsTarget(BUDGET_TRANSACTIONS_INBOX_ID);
}

/** Wide screens show categories beside bookings (see .budget-spend-split). */
export const BUDGET_SPEND_SPLIT_MEDIA = "(min-width: 1280px)";

export function budgetSpendSplitActive(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia(BUDGET_SPEND_SPLIT_MEDIA).matches
  );
}

/**
 * Whether a category pick should move the page to the bookings.
 * Stacked: always, the list is far below. Side by side: only when the
 * reader has scrolled past the top of the bookings, so the filtered list
 * starts in view; otherwise nothing moves.
 */
export function shouldRevealActualsBookings(
  split: boolean,
  bookingsTop: number | null,
  pinnedTop: number,
): boolean {
  if (!split) return true;
  if (bookingsTop == null) return false;
  return bookingsTop < pinnedTop;
}

/** Category pick → bookings, without a jump when they sit side by side. */
export function revealActualsBookings(): void {
  if (typeof document === "undefined") return;
  const split = budgetSpendSplitActive();
  const el = document.getElementById(BUDGET_TRANSACTIONS_INBOX_ID);
  const main = document.getElementById("main-content");
  // Side by side the category column is pinned. Line the bookings up with
  // it, so the list starts in view and nothing above peeks between them.
  const pinned = split
    ? el?.parentElement?.querySelector<HTMLElement>(
        ".budget-spend-split__categories",
      )
    : null;
  // Stacked, or one account (no category column): the list is below.
  if (!pinned) {
    jumpToActualsTarget(BUDGET_TRANSACTIONS_INBOX_ID);
    return;
  }
  if (!el || !main) return;
  // Where the column sticks, from its CSS: its own box may have been carried
  // away when a shorter list let the browser clamp the scroll.
  const top = el.getBoundingClientRect().top;
  const pinnedTop =
    main.getBoundingClientRect().top +
    (Number.parseFloat(getComputedStyle(main).paddingTop) || 0) +
    (Number.parseFloat(getComputedStyle(pinned).top) || 0);
  if (shouldRevealActualsBookings(split, top, pinnedTop)) {
    main.scrollTo({ top: main.scrollTop + (top - pinnedTop) });
  }
}

/**
 * URL category filter helpers — single category today.
 * Multi-select can join labels with `,` without changing callers that use
 * `resolveBudgetCategoryFilter` / `toggleCategoryFilter` (still single).
 */
export function parseCategoryFilterParam(
  raw: string | null | undefined,
): string[] {
  if (raw == null || raw.trim() === "") return [];
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (trimmed) out.push(trimmed);
  }
  return out;
}

export function serializeCategoryFilterParam(
  categories: readonly string[],
): string | null {
  const cleaned: string[] = [];
  for (const category of categories) {
    const trimmed = category.trim();
    if (trimmed) cleaned.push(trimmed);
  }
  return cleaned.length > 0 ? cleaned.join(",") : null;
}

/** Primary selected category (first of multi-ready list). */
export function primaryCategoryFilter(
  categories: readonly string[],
): string | null {
  return categories[0] ?? null;
}

export function sortCategorySummaryRows(
  rows: CategorySummaryRow[],
  column: CategorySummarySortColumn,
  desc: boolean,
  categoryLabel: (category: string) => string,
  locale = "en",
): CategorySummaryRow[] {
  const list = [...rows];

  list.sort((a, b) => {
    let cmp = 0;
    switch (column) {
      case "category":
        cmp = categoryLabel(a.category).localeCompare(
          categoryLabel(b.category),
          locale,
        );
        break;
      case "planned":
        cmp = a.planned - b.planned;
        break;
      case "actual":
        cmp = a.actual - b.actual;
        break;
      case "variance":
        cmp = a.variance - b.variance;
        break;
      case "sharePct":
        cmp = a.sharePct - b.sharePct;
        break;
      default:
        cmp = 0;
    }
    if (cmp !== 0) return desc ? -cmp : cmp;
    return categoryLabel(a.category).localeCompare(
      categoryLabel(b.category),
      locale,
    );
  });
  return list;
}

/** Default Actuals order: largest actual first, then label A→Z. */
export function defaultCategorySummarySort(
  rows: CategorySummaryRow[],
  categoryLabel: (category: string) => string,
  locale = "en",
): CategorySummaryRow[] {
  return sortCategorySummaryRows(rows, "actual", true, categoryLabel, locale);
}

type ActualsCategorySortable = {
  category: string;
  flow: BudgetFlow;
  actual: number;
};

/**
 * Card gallery order. Same as the category table default: largest actual first.
 */
export function sortBudgetCategoriesForActualsDisplay<
  T extends ActualsCategorySortable,
>(
  rows: readonly T[],
  options?: {
    categoryLabel?: (category: string) => string;
    locale?: string;
  },
): T[] {
  const label = options?.categoryLabel ?? ((c: string) => c);
  const locale = options?.locale ?? "en";

  return [...rows].sort((a, b) => {
    if (a.actual !== b.actual) return b.actual - a.actual;
    return label(a.category).localeCompare(label(b.category), locale);
  });
}
