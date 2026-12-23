/**
 * Haushalt dashboard „Kategorien“ card (2026-12-21): each spending
 * category of the month against its plan. Calm while within its plan,
 * marked once over it; a category with spending and no plan counts as over.
 * Same budget rows and transfer rule as the month's Ausgaben and plan.
 */

import { excludesFromBudgetTotals } from "@/lib/captain/budget/budget-categories-shared";
import {
  budgetEntryActualForAggregation,
  collectBudgetRollupBuckets,
} from "@/lib/captain/budget/budget-rollup-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

export type BridgeCategoryPlanRow = {
  category: string;
  /** Spent this month (rollup parity with Ist). */
  actual: number;
  /** Planned for this month; 0 when the category has no plan. */
  planned: number;
};

/**
 * Expense categories of one month with spending or a plan, largest first
 * (the bigger of spent and planned). Transfers are left out, as in the
 * month's totals, so the rows add up to Ausgaben and the plan.
 */
export function buildBridgeCategoryPlanRows(
  entries: readonly BudgetEntryRow[],
): BridgeCategoryPlanRow[] {
  const rollupBuckets = collectBudgetRollupBuckets(entries);
  const byCategory = new Map<string, { actual: number; planned: number }>();
  for (const row of entries) {
    if (row.flow !== "expense") continue;
    if (excludesFromBudgetTotals(row)) continue;
    const actual = budgetEntryActualForAggregation(row, rollupBuckets);
    const planned = Number.isFinite(row.planned) ? row.planned : 0;
    const category = row.category.trim() || "Other";
    const cur = byCategory.get(category) ?? { actual: 0, planned: 0 };
    cur.actual += Number.isFinite(actual) ? actual : 0;
    cur.planned += planned;
    byCategory.set(category, cur);
  }
  return [...byCategory.entries()]
    .map(([category, totals]) => ({
      category,
      actual: Math.max(totals.actual, 0),
      planned: Math.max(totals.planned, 0),
    }))
    .filter((row) => row.actual > 0 || row.planned > 0)
    .sort(
      (a, b) =>
        Math.max(b.actual, b.planned) - Math.max(a.actual, a.planned) ||
        a.category.localeCompare(b.category),
    );
}

/** The budget's bucket for spending without a category („Nicht zugeordnet“). */
export const BRIDGE_CATEGORY_UNASSIGNED = "Other";

/** Over-plan rows the table shows before it counts the rest. */
export const BRIDGE_CATEGORY_WATCH_LIMIT = 5;

/** Rows the deviation view shows (over first, then the most room). */
export const BRIDGE_CATEGORY_DEVIATION_LIMIT = 8;

export type BridgeCategoryWatchRow = BridgeCategoryPlanRow & {
  /** Spent past the plan (all of it without a plan); 0 within plan. */
  overBy: number;
  /** Still free in the plan; 0 at or over plan. */
  room: number;
};

export type BridgeCategoryWatch = {
  /** Spending still waiting for a category: an action, not a row. */
  unassigned: { actual: number } | null;
  /** Over plan or without one, the largest overspend first. */
  over: BridgeCategoryWatchRow[];
  /** Over-plan categories past the limit. */
  overMore: number;
  /** All over-plan categories. */
  overCount: number;
  /** Within plan: how many and how much room they leave together. */
  withinCount: number;
  withinRoom: number;
  /**
   * Deviation view: over rows (right, gold) then the most room left (left),
   * on one scale; `scale` is the largest deviation shown.
   */
  deviation: { rows: BridgeCategoryWatchRow[]; scale: number };
};

/**
 * Kategorien on the Haushalt dashboard as „Wo es klemmt“
 * (2026-12-21, mockup G variant A): „Nicht zugeordnet“ is an action line,
 * only what is over plan gets a row, everything within plan is one line
 * with its room. Null when no category has a plan, as before.
 */
export function bridgeCategoryWatch(
  rows: readonly BridgeCategoryPlanRow[],
  limit = BRIDGE_CATEGORY_WATCH_LIMIT,
): BridgeCategoryWatch | null {
  if (!rows.some((row) => row.planned > 0)) return null;
  const finite = (value: number) => (Number.isFinite(value) ? value : 0);
  let unassignedActual = 0;
  const over: BridgeCategoryWatchRow[] = [];
  const within: BridgeCategoryWatchRow[] = [];
  for (const row of rows) {
    const actual = Math.max(finite(row.actual), 0);
    const planned = Math.max(finite(row.planned), 0);
    if (row.category === BRIDGE_CATEGORY_UNASSIGNED) {
      unassignedActual += actual;
      continue;
    }
    const watched = {
      ...row,
      actual,
      planned,
      overBy: Math.max(actual - planned, 0),
      room: planned > 0 ? Math.max(planned - actual, 0) : 0,
    };
    if (watched.overBy > 0) over.push(watched);
    else if (planned > 0) within.push(watched);
  }
  over.sort(
    (a, b) => b.overBy - a.overBy || a.category.localeCompare(b.category),
  );
  within.sort(
    (a, b) => b.room - a.room || a.category.localeCompare(b.category),
  );
  const shown = over.slice(0, Math.max(limit, 1));
  const deviationRows = [
    ...over.slice(0, BRIDGE_CATEGORY_DEVIATION_LIMIT),
    ...within.filter((row) => row.room > 0),
  ].slice(0, BRIDGE_CATEGORY_DEVIATION_LIMIT);
  const scale = Math.max(
    0,
    ...deviationRows.map((row) => Math.max(row.overBy, row.room)),
  );
  return {
    unassigned: unassignedActual > 0 ? { actual: unassignedActual } : null,
    over: shown,
    overMore: Math.max(over.length - shown.length, 0),
    overCount: over.length,
    withinCount: within.length,
    withinRoom: within.reduce((sum, row) => sum + row.room, 0),
    deviation: { rows: deviationRows, scale },
  };
}

/** Categories „Wohin das Geld ging“ names before it sums up the rest. */
export const BRIDGE_CATEGORY_SPEND_LIMIT = 5;

export type BridgeCategorySpend = {
  /** The largest categories, largest first. */
  rows: { category: string; actual: number }[];
  /** The other categories together. */
  rest: { count: number; actual: number } | null;
  /** Spending still waiting for a category: an action, not a row. */
  unassigned: { actual: number } | null;
  /** Longest bar: the largest amount shown. */
  scale: number;
};

/**
 * The month by category for a captain without a budget, where „Wo es
 * klemmt“ has nothing to compare. Rows, rest and unassigned add up to the
 * month's Ausgaben. Null with a plan, or with nothing spent.
 */
export function bridgeCategorySpend(
  rows: readonly BridgeCategoryPlanRow[],
  limit = BRIDGE_CATEGORY_SPEND_LIMIT,
): BridgeCategorySpend | null {
  if (rows.some((row) => row.planned > 0)) return null;
  const spent = rows
    .filter((row) => Number.isFinite(row.actual) && row.actual > 0)
    .map(({ category, actual }) => ({ category, actual }))
    .sort(
      (a, b) => b.actual - a.actual || a.category.localeCompare(b.category),
    );
  if (spent.length === 0) return null;
  const sum = (part: typeof spent) =>
    part.reduce((total, row) => total + row.actual, 0);
  const open = spent.filter(
    (row) => row.category === BRIDGE_CATEGORY_UNASSIGNED,
  );
  const named = spent.filter(
    (row) => row.category !== BRIDGE_CATEGORY_UNASSIGNED,
  );
  // One category more takes no more room than the line that would sum it up.
  const shown = named.slice(0, named.length === limit + 1 ? limit + 1 : limit);
  const others = named.slice(shown.length);
  const rest =
    others.length > 0 ? { count: others.length, actual: sum(others) } : null;
  return {
    rows: shown,
    rest,
    unassigned: open.length > 0 ? { actual: sum(open) } : null,
    scale: Math.max(shown[0]?.actual ?? 0, rest?.actual ?? 0),
  };
}

export type BridgeCategoryViewMode = "table" | "deviation";

export const BRIDGE_CATEGORY_VIEW_STORAGE_KEY =
  "captain.bridge.categories.view";

export const BRIDGE_CATEGORY_VIEW_DEFAULT: BridgeCategoryViewMode = "table";

const BRIDGE_CATEGORY_VIEW_CHANGE_EVENT =
  "captain-bridge-categories-view-change";

export function parseBridgeCategoryViewMode(
  value: string | null | undefined,
): BridgeCategoryViewMode | null {
  return value === "table" || value === "deviation" ? value : null;
}

/** The view this device picked last (B as a toggle in the card). */
export function readBridgeCategoryViewMode(): BridgeCategoryViewMode {
  if (typeof window === "undefined") return BRIDGE_CATEGORY_VIEW_DEFAULT;
  try {
    return (
      parseBridgeCategoryViewMode(
        window.localStorage.getItem(BRIDGE_CATEGORY_VIEW_STORAGE_KEY),
      ) ?? BRIDGE_CATEGORY_VIEW_DEFAULT
    );
  } catch {
    return BRIDGE_CATEGORY_VIEW_DEFAULT;
  }
}

export function subscribeBridgeCategoryViewMode(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(BRIDGE_CATEGORY_VIEW_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(BRIDGE_CATEGORY_VIEW_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

export function writeBridgeCategoryViewMode(
  mode: BridgeCategoryViewMode,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BRIDGE_CATEGORY_VIEW_STORAGE_KEY, mode);
    window.dispatchEvent(new Event(BRIDGE_CATEGORY_VIEW_CHANGE_EVENT));
  } catch {
    /* private mode / quota */
  }
}
