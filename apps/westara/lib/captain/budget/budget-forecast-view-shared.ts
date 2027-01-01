/** Client-safe budget forecast table view — year grid vs near-term focus. */

import type { YearForecastLine } from "@/lib/captain/budget/budget-shared";
import { monthLabel, periodLabel } from "@/lib/captain/budget/budget-shared";
import {
  BUDGET_FOCUS_COLUMN_CLASS,
  BUDGET_FOCUS_COLUMN_HEADER_CLASS,
} from "@/lib/captain/budget/budget-ui-shared";

export const BUDGET_FORECAST_VIEWS = ["year", "focus"] as const;

export type BudgetForecastView = (typeof BUDGET_FORECAST_VIEWS)[number];

export const FORECAST_FOCUS_MONTH_COUNT = 3;

export function parseBudgetForecastView(
  raw: string | null | undefined,
): BudgetForecastView {
  // Explicit year only; anything else (incl. null) is focus — calmer default grid.
  return raw === "year" ? "year" : "focus";
}

/**
 * Resolves view from URL.
 * Default (unset): focus (near-term 3 months) on all viewports — full year is opt-in.
 */
export function resolveBudgetForecastView(
  raw: string | null | undefined,
  _isMobile: boolean,
): BudgetForecastView {
  void _isMobile;
  if (raw === "year") return "year";
  if (raw === "focus") return "focus";
  return "focus";
}

export function toggleBudgetForecastView(
  view: BudgetForecastView,
): BudgetForecastView {
  return view === "focus" ? "year" : "focus";
}

export function resolveForecastAnchorMonth(args: {
  year: number;
  currentYear: number;
  currentMonth: number;
}): number {
  if (args.year === args.currentYear) return args.currentMonth;
  return 1;
}

/**
 * Month for a new plan line when the captain did not click a cell.
 * Uses the view anchor (calendar month in the current year, January otherwise).
 * Do not use the last populated month — a full-year plan would land in December.
 */
export function defaultMonthForForecastCreate(args: {
  cellMonth?: number | null;
  year: number;
  currentYear: number;
  currentMonth: number;
}): number {
  const cell = args.cellMonth;
  if (cell != null && Number.isInteger(cell) && cell >= 1 && cell <= 12) {
    return cell;
  }
  return resolveForecastAnchorMonth(args);
}

/**
 * Three-month focus window within the year.
 * In November or December, backs up to Oct–Dec so the "3 months" view
 * always shows three full months instead of collapsing to 1–2 columns.
 */
export function buildFocusMonths(anchorMonth: number): number[] {
  const start = Math.max(
    1,
    Math.min(anchorMonth, 12 - FORECAST_FOCUS_MONTH_COUNT + 1),
  );
  return Array.from(
    { length: FORECAST_FOCUS_MONTH_COUNT },
    (_, index) => start + index,
  );
}

export function buildForecastVisibleMonths(
  view: BudgetForecastView,
  anchorMonth: number,
): number[] {
  if (view === "focus") return buildFocusMonths(anchorMonth);
  return Array.from({ length: 12 }, (_, index) => index + 1);
}

export function focusPeriodLabel(
  year: number,
  months: number[],
  locale?: string,
): string {
  if (months.length === 0) return String(year);
  if (months.length === 1) return periodLabel(year, months[0] ?? 1, locale);
  const first = monthLabel(months[0] ?? 1, locale);
  const last = monthLabel(months[months.length - 1] ?? 1, locale);
  return `${first}–${last} ${year}`;
}

export function sumLinePlannedForMonths(
  line: YearForecastLine,
  months: number[],
): number {
  return months.reduce((sum, month) => sum + (line.byMonth[month] ?? 0), 0);
}

export function sumMonthTotalsForMonths(
  totals: Record<number, number>,
  months: number[],
): number {
  return months.reduce((sum, month) => sum + (totals[month] ?? 0), 0);
}

/**
 * Steady when every visible month carries the same amount and that amount
 * is above zero. Zeros and a mix stay expanded so empty months remain "—".
 */
export function isSteadyAcrossMonths(
  line: Pick<YearForecastLine, "byMonth">,
  months: readonly number[],
): boolean {
  if (months.length === 0) return false;
  const first = line.byMonth[months[0] ?? 0] ?? 0;
  if (!(first > 0)) return false;
  return months.every((month) => (line.byMonth[month] ?? 0) === first);
}

/**
 * Scope beside KPI labels and chapter totals.
 * Year view is the year. A focus window drops the year; the page title keeps it.
 */
export function forecastVisiblePeriodScope(args: {
  view: BudgetForecastView;
  year: number;
  months: readonly number[];
  monthLabel: (month: number) => string;
}): string {
  if (args.view === "year" || args.months.length === 0) {
    return String(args.year);
  }
  if (args.months.length === 1) {
    return args.monthLabel(args.months[0] ?? 1);
  }
  const first = args.monthLabel(args.months[0] ?? 1);
  const last = args.monthLabel(args.months[args.months.length - 1] ?? 1);
  return `${first}–${last}`;
}

/** @deprecated Prefer BUDGET_FOCUS_COLUMN_CLASS — same token, shared with Actuals Ist. */
export const FORECAST_NOW_COLUMN_CLASS = BUDGET_FOCUS_COLUMN_CLASS;

/** @deprecated Prefer BUDGET_FOCUS_COLUMN_HEADER_CLASS — same token, shared with Actuals Ist. */
export const FORECAST_NOW_HEADER_CLASS = BUDGET_FOCUS_COLUMN_HEADER_CLASS;

export function forecastNowColumnClass(
  month: number,
  highlightMonth: number | undefined,
  showNowBand: boolean,
): string {
  if (!showNowBand || !highlightMonth || month !== highlightMonth) return "";
  return BUDGET_FOCUS_COLUMN_CLASS;
}

export function forecastNowHeaderClass(
  month: number,
  highlightMonth: number | undefined,
  showNowBand: boolean,
): string {
  if (!showNowBand || !highlightMonth || month !== highlightMonth) return "";
  return BUDGET_FOCUS_COLUMN_HEADER_CLASS;
}
