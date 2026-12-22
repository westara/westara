/**
 * Übersicht Haushalts-Geldfluss — glance truth helpers (pure, no I/O).
 * Open-month MTD labels, saldo tone, sparquote formatting, plan pace tick.
 */

import { summarizeTransactionsCashFlow } from "@/lib/captain/budget/budget-actuals-account-filter-shared";
import { excludesFromBudgetTotals } from "@/lib/captain/budget/budget-categories-shared";
import {
  formatPctPoints,
  formatPercentPoints,
} from "@/lib/captain/core/formatters";
import { CAPTAIN_STATUS_POSITIVE_TEXT } from "@/lib/captain/core/ui-classes-shared";

/** When 90d income is below this share of spend, show a spend×income fact. */
export const SAVINGS_RATE_LOW_INCOME_SHARE = 0.25;

export type SavingsRateGlance =
  | { kind: "rate"; rate: number; fractionDigits: 0 | 1 }
  | { kind: "spend_multiple"; multiple: number }
  | { kind: "empty" };

export type PlanMeterTone = "neutral" | "warning";

export type PlanMeterState = {
  fillPct: number;
  /** Elapsed share of the open month; null when closed / no pace. */
  pacePct: number | null;
  tone: PlanMeterTone;
};

/**
 * Open month: negative saldo stays neutral foreground.
 * Closed month: crimson only when the month finished negative.
 */
export function bridgeCashflowNetToneClass(
  net: number,
  monthClosed: boolean,
): string {
  if (net > 0) return CAPTAIN_STATUS_POSITIVE_TEXT;
  if (net < 0 && monthClosed) return "captain-text-crimson";
  return "text-muted-foreground";
}

/**
 * Sparquote 90T glance: extreme low-income windows become a plain multiple
 * fact; otherwise a signed rate (0 decimals when |rate| ≥ 100).
 */
export function resolveSavingsRateGlance(input: {
  rate: number | null;
  income90: number;
  consumption90: number;
}): SavingsRateGlance {
  const income = Number.isFinite(input.income90) ? input.income90 : 0;
  const spend = Number.isFinite(input.consumption90) ? input.consumption90 : 0;

  if (spend > 0 && income < spend * SAVINGS_RATE_LOW_INCOME_SHARE) {
    if (income <= 0) return { kind: "empty" };
    const multiple = Math.round((spend / income) * 10) / 10;
    if (Number.isFinite(multiple) && multiple >= 1) {
      return { kind: "spend_multiple", multiple };
    }
  }

  const rate = input.rate;
  if (rate == null || !Number.isFinite(rate)) return { kind: "empty" };
  if (Math.abs(rate) >= 1000) return { kind: "empty" };

  return {
    kind: "rate",
    rate,
    fractionDigits: Math.abs(rate) >= 100 ? 0 : 1,
  };
}

/** Intl rate glance (de `−199 %` / `12,3 %`, U+00A0). Sign matches the arrow. */
export function formatSavingsRateGlanceText(
  glance: Extract<SavingsRateGlance, { kind: "rate" }>,
  formatLocale: string,
): string {
  return formatPercentPoints(glance.rate, formatLocale, glance.fractionDigits);
}

/** Locale figure for a spend-multiple glance (`5` / `2,5`). */
export function formatSpendMultipleFigure(
  multiple: number,
  formatLocale: string,
): string {
  return formatPctPoints(
    multiple,
    formatLocale,
    Number.isInteger(multiple) ? 0 : 1,
  );
}

/**
 * Plan meter: pace tick at calendar elapsed; warning fill when spend is ahead.
 * Closed months keep the fill without a pace tick.
 */
export function resolvePlanMeterState(input: {
  spentPct: number;
  calendarElapsedPct: number;
  monthClosed: boolean;
}): PlanMeterState {
  const fillPct = Math.min(100, Math.max(0, input.spentPct));
  if (input.monthClosed) {
    return { fillPct, pacePct: null, tone: "neutral" };
  }
  const pacePct = Math.min(100, Math.max(0, input.calendarElapsedPct));
  const tone: PlanMeterTone = fillPct > pacePct ? "warning" : "neutral";
  return { fillPct, pacePct, tone };
}

type GlanceBooking = {
  date: string;
  flow: string;
  amount: number;
  category?: string | null;
  splitRole?: string | null;
};

/**
 * Same rows the month rollup counts: not a split identity, not an internal
 * transfer. Inbox SQL already drops portfolio accounts and import twins.
 */
export function glanceBookingCountsTowardActuals(
  row: Pick<GlanceBooking, "flow" | "category" | "splitRole">,
): row is GlanceBooking & { flow: "income" | "expense" } {
  if (row.splitRole === "identity") return false;
  if (row.flow !== "income" && row.flow !== "expense") return false;
  if (row.category && excludesFromBudgetTotals({ category: row.category })) {
    return false;
  }
  return true;
}

/** Open-month Rein/Raus/Übrig through `day`, matching the “bis {date}” label. */
export function summarizeGlanceCashFlowThroughDay(
  rows: readonly GlanceBooking[],
  year: number,
  month: number,
  day: number,
) {
  const scoped = filterTransactionsThroughDay(rows, year, month, day).filter(
    glanceBookingCountsTowardActuals,
  );
  return summarizeTransactionsCashFlow(scoped);
}

/** Keep bookings on/before `day` inside `year`/`month` (ISO `YYYY-MM-DD`). */
export function filterTransactionsThroughDay<T extends { date: string }>(
  rows: readonly T[],
  year: number,
  month: number,
  day: number,
): T[] {
  const prefix = `${year}-${String(month).padStart(2, "0")}-`;
  const cap = `${prefix}${String(Math.min(31, Math.max(1, day))).padStart(2, "0")}`;
  return rows.filter((row) => {
    const date = row.date.trim();
    return date.startsWith(prefix) && date <= cap;
  });
}

/**
 * Same day-of-month net in a prior month from bookings.
 * Null when that window has no countable income/spend.
 */
export function priorMonthSameDayNet(
  rows: readonly GlanceBooking[],
  year: number,
  month: number,
  day: number,
): number | null {
  const cash = summarizeGlanceCashFlowThroughDay(rows, year, month, day);
  if (cash.incomeActual <= 0 && cash.expenseActual <= 0) return null;
  return cash.netActual;
}
