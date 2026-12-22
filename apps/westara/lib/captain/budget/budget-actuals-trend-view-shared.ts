/** Actuals year-chart shape and plan marks. Client storage only. */

export const BUDGET_ACTUALS_TREND_SHAPES = ["lines", "bars"] as const;

export type BudgetActualsTrendShape =
  (typeof BUDGET_ACTUALS_TREND_SHAPES)[number];

/** Lines match the chart captains already have. Bars are the other reading. */
export const BUDGET_ACTUALS_TREND_SHAPE_DEFAULT: BudgetActualsTrendShape =
  "lines";

export const BUDGET_ACTUALS_TREND_SHAPE_STORAGE_KEY =
  "captain.budget.actuals.trend-shape.v1";

const BUDGET_ACTUALS_TREND_SHAPE_CHANGE_EVENT =
  "captain-budget-actuals-trend-shape-change";

/** Plan marks on, so the first view stays planned vs actual. */
export const BUDGET_ACTUALS_TREND_PLAN_DEFAULT = true;

/** Y-axis width plus chart margins. The column is sized on the plot, not the card. */
const TREND_BAR_AXIS_CHROME_PX = 70;
const TREND_BAR_MIN_PX = 8;
const TREND_BAR_MAX_PX = 28;
/** Share of each month that is the column. The rest is the gap between months. */
const TREND_BAR_BAND_SHARE = 0.4;

/**
 * Width of one Actuals month column. Income and spend share it.
 * Narrower than the month slot so neighbouring months keep air.
 */
export function budgetTrendBarColumnPx(
  chartWidth: number,
  monthCount: number,
): number {
  if (!(chartWidth > 0) || !(monthCount > 0)) return TREND_BAR_MIN_PX;
  const plot = Math.max(0, chartWidth - TREND_BAR_AXIS_CHROME_PX);
  const column = Math.round((plot / monthCount) * TREND_BAR_BAND_SHARE);
  return Math.min(TREND_BAR_MAX_PX, Math.max(TREND_BAR_MIN_PX, column));
}

export const BUDGET_ACTUALS_TREND_PLAN_STORAGE_KEY =
  "captain.budget.actuals.trend-plan.v1";

const BUDGET_ACTUALS_TREND_PLAN_CHANGE_EVENT =
  "captain-budget-actuals-trend-plan-change";

export function parseBudgetActualsTrendShape(
  value: string | null | undefined,
): BudgetActualsTrendShape | null {
  if (value === "lines" || value === "bars") return value;
  return null;
}

export function parseBudgetActualsTrendPlan(
  value: string | null | undefined,
): boolean | null {
  if (value === "on") return true;
  if (value === "off") return false;
  return null;
}

export function readBudgetActualsTrendShape(): BudgetActualsTrendShape {
  if (typeof window === "undefined") {
    return BUDGET_ACTUALS_TREND_SHAPE_DEFAULT;
  }
  try {
    return (
      parseBudgetActualsTrendShape(
        window.localStorage.getItem(BUDGET_ACTUALS_TREND_SHAPE_STORAGE_KEY),
      ) ?? BUDGET_ACTUALS_TREND_SHAPE_DEFAULT
    );
  } catch {
    return BUDGET_ACTUALS_TREND_SHAPE_DEFAULT;
  }
}

export function readBudgetActualsTrendPlan(): boolean {
  if (typeof window === "undefined") return BUDGET_ACTUALS_TREND_PLAN_DEFAULT;
  try {
    return (
      parseBudgetActualsTrendPlan(
        window.localStorage.getItem(BUDGET_ACTUALS_TREND_PLAN_STORAGE_KEY),
      ) ?? BUDGET_ACTUALS_TREND_PLAN_DEFAULT
    );
  } catch {
    return BUDGET_ACTUALS_TREND_PLAN_DEFAULT;
  }
}

export function subscribeBudgetActualsTrendShape(
  onStoreChange: () => void,
): () => void {
  return subscribeTrendPref(
    BUDGET_ACTUALS_TREND_SHAPE_CHANGE_EVENT,
    onStoreChange,
  );
}

export function subscribeBudgetActualsTrendPlan(
  onStoreChange: () => void,
): () => void {
  return subscribeTrendPref(
    BUDGET_ACTUALS_TREND_PLAN_CHANGE_EVENT,
    onStoreChange,
  );
}

function subscribeTrendPref(
  eventName: string,
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(eventName, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(eventName, handler);
    window.removeEventListener("storage", handler);
  };
}

export function writeBudgetActualsTrendShape(
  shape: BudgetActualsTrendShape,
): void {
  writeTrendPref(
    BUDGET_ACTUALS_TREND_SHAPE_STORAGE_KEY,
    shape,
    BUDGET_ACTUALS_TREND_SHAPE_CHANGE_EVENT,
  );
}

export function writeBudgetActualsTrendPlan(showPlan: boolean): void {
  writeTrendPref(
    BUDGET_ACTUALS_TREND_PLAN_STORAGE_KEY,
    showPlan ? "on" : "off",
    BUDGET_ACTUALS_TREND_PLAN_CHANGE_EVENT,
  );
}

function writeTrendPref(key: string, value: string, eventName: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
    window.dispatchEvent(new Event(eventName));
  } catch {
    /* private mode / quota */
  }
}
