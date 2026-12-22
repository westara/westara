/**
 * Daily spend bars for the Übersicht household chart (Monat chip).
 * Pure numbers. The 6m / year saldo plot stays in bridge-cashflow-trend-shared.
 */

import { glanceBookingCountsTowardActuals } from "@/lib/captain/bridge/bridge-cashflow-glance-truth-shared";
import {
  BRIDGE_CASHFLOW_TREND_PAD,
  BRIDGE_CASHFLOW_TREND_VIEW_H,
  BRIDGE_CASHFLOW_TREND_VIEW_W,
  type BridgeCashflowTrendPad,
} from "@/lib/captain/bridge/bridge-cashflow-trend-shared";

/** Trailing window for the dashed daily-average line. */
export const BRIDGE_CASHFLOW_DAILY_AVG_DAYS = 28;

/** A day is marked when spend is strictly above this multiple of the average. */
export const BRIDGE_CASHFLOW_DAILY_ABOVE_AVG_RATIO = 1.35;

/** Fewer known days than this: omit the average (and the above-average mark). */
export const BRIDGE_CASHFLOW_DAILY_AVG_MIN_DAYS = 14;

export type BridgeCashflowDailyBooking = {
  date: string;
  flow: string;
  amount: number;
  category?: string | null;
  splitRole?: string | null;
};

export type BridgeCashflowDailyPoint = {
  day: number;
  expense: number;
  /** Spend is more than 35% above the trailing 4-week daily average. */
  aboveAvg: boolean;
  /** Open month's latest day — hatched, and left out of the average. */
  partial: boolean;
};

export type BridgeCashflowDailySeries = {
  year: number;
  month: number;
  throughDay: number;
  points: BridgeCashflowDailyPoint[];
  /** Null when the trailing window has fewer than 14 known days. */
  avgPerDay: number | null;
};

export type BridgeCashflowDailyPair = {
  current: BridgeCashflowDailySeries | null;
  previous: BridgeCashflowDailySeries | null;
};

export const EMPTY_BRIDGE_CASHFLOW_DAILY_PAIR: BridgeCashflowDailyPair = {
  current: null,
  previous: null,
};

export type BridgeCashflowDailyBarTone =
  | "muted"
  | "above"
  | "partial"
  | "above-partial";

export type BridgeCashflowDailyBar = {
  index: number;
  day: number;
  expense: number;
  aboveAvg: boolean;
  partial: boolean;
  tone: BridgeCashflowDailyBarTone;
  showLabel: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  hitX: number;
  hitY: number;
  hitWidth: number;
  hitHeight: number;
};

export type BridgeCashflowDailyPlot = {
  width: number;
  height: number;
  baselineY: number;
  /** Null when the series has no average. */
  avgY: number | null;
  bars: BridgeCashflowDailyBar[];
};

function roundPlot(value: number): number {
  return Math.round(value * 100) / 100;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function bridgeCashflowDailyIso(
  year: number,
  month: number,
  day: number,
): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function shiftIso(iso: string, deltaDays: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const utc = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
  utc.setUTCDate(utc.getUTCDate() + deltaDays);
  return bridgeCashflowDailyIso(
    utc.getUTCFullYear(),
    utc.getUTCMonth() + 1,
    utc.getUTCDate(),
  );
}

function expenseByDay(
  rows: readonly BridgeCashflowDailyBooking[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of rows) {
    if (!glanceBookingCountsTowardActuals(row) || row.flow !== "expense") {
      continue;
    }
    const date = row.date.trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const amount = Number.isFinite(row.amount) ? Math.abs(row.amount) : 0;
    if (amount <= 0) continue;
    map.set(date, (map.get(date) ?? 0) + amount);
  }
  return map;
}

function dailyBarTone(
  point: BridgeCashflowDailyPoint,
): BridgeCashflowDailyBarTone {
  if (point.aboveAvg && point.partial) return "above-partial";
  if (point.aboveAvg) return "above";
  if (point.partial) return "partial";
  return "muted";
}

/** Day numbers collide past ~10 columns — keep 1, every 5th, and the last day. */
export function bridgeCashflowDailyShowLabel(
  day: number,
  count: number,
  isLast: boolean,
): boolean {
  if (count <= 10) return true;
  if (isLast || day === 1) return true;
  return day % 5 === 0;
}

/**
 * One calendar month of daily spend, day 1 through `throughDay`.
 * Average uses the 28 days ending the day before an open partial day.
 * Days before `historyFrom` are unknown and shorten the window instead of
 * counting as zero.
 */
export function buildBridgeCashflowDailySeries(input: {
  bookings: readonly BridgeCashflowDailyBooking[];
  year: number;
  month: number;
  throughDay: number;
  historyFrom: string;
  partialDay?: number | null;
}): BridgeCashflowDailySeries | null {
  const lastDay = daysInMonth(input.year, input.month);
  const through = Math.min(lastDay, Math.max(1, Math.floor(input.throughDay)));
  const byDay = expenseByDay(input.bookings);
  const endIso = bridgeCashflowDailyIso(input.year, input.month, through);
  const partial =
    input.partialDay != null &&
    input.partialDay >= 1 &&
    input.partialDay <= through
      ? input.partialDay
      : null;
  const avgEndIso = partial === through ? shiftIso(endIso, -1) : endIso;
  const windowStart = shiftIso(
    avgEndIso,
    -(BRIDGE_CASHFLOW_DAILY_AVG_DAYS - 1),
  );
  const avgStart =
    windowStart < input.historyFrom ? input.historyFrom : windowStart;

  let dayCount = 0;
  let sum = 0;
  if (avgStart <= avgEndIso) {
    let cursor = avgStart;
    while (
      cursor <= avgEndIso &&
      dayCount < BRIDGE_CASHFLOW_DAILY_AVG_DAYS + 2
    ) {
      dayCount += 1;
      sum += byDay.get(cursor) ?? 0;
      cursor = shiftIso(cursor, 1);
    }
  }
  const avgPerDay =
    dayCount >= BRIDGE_CASHFLOW_DAILY_AVG_MIN_DAYS ? sum / dayCount : null;
  const threshold =
    avgPerDay != null && avgPerDay > 0
      ? avgPerDay * BRIDGE_CASHFLOW_DAILY_ABOVE_AVG_RATIO
      : null;

  const points: BridgeCashflowDailyPoint[] = [];
  let anySpend = false;
  for (let day = 1; day <= through; day += 1) {
    const expense =
      byDay.get(bridgeCashflowDailyIso(input.year, input.month, day)) ?? 0;
    if (expense > 0) anySpend = true;
    points.push({
      day,
      expense,
      aboveAvg: threshold != null && expense > threshold,
      partial: partial === day,
    });
  }
  if (!anySpend) return null;
  return {
    year: input.year,
    month: input.month,
    throughDay: through,
    points,
    avgPerDay,
  };
}

/** This month, and Last when that month's bookings were loaded. */
export function buildBridgeCashflowDailyPair(input: {
  currentBookings: readonly BridgeCashflowDailyBooking[];
  previousBookings: readonly BridgeCashflowDailyBooking[];
  year: number;
  month: number;
  previousYear: number;
  previousMonth: number;
  asOfDay: number;
  monthClosed: boolean;
}): BridgeCashflowDailyPair {
  const currentLast = daysInMonth(input.year, input.month);
  const through = input.monthClosed
    ? currentLast
    : Math.min(Math.max(1, input.asOfDay), currentLast);
  const previousStart = bridgeCashflowDailyIso(
    input.previousYear,
    input.previousMonth,
    1,
  );
  const currentStart = bridgeCashflowDailyIso(input.year, input.month, 1);
  const current = buildBridgeCashflowDailySeries({
    bookings: input.monthClosed
      ? input.currentBookings
      : [...input.previousBookings, ...input.currentBookings],
    year: input.year,
    month: input.month,
    throughDay: through,
    historyFrom: input.monthClosed ? currentStart : previousStart,
    partialDay: input.monthClosed ? null : through,
  });
  const previous = input.monthClosed
    ? null
    : buildBridgeCashflowDailySeries({
        bookings: input.previousBookings,
        year: input.previousYear,
        month: input.previousMonth,
        throughDay: daysInMonth(input.previousYear, input.previousMonth),
        historyFrom: previousStart,
        partialDay: null,
      });
  return { current, previous };
}

/** Upward spend bars. Height is the day's expense; the average is a hairline. */
export function buildBridgeCashflowDailyPlot(
  series: BridgeCashflowDailySeries,
  width = BRIDGE_CASHFLOW_TREND_VIEW_W,
  height = BRIDGE_CASHFLOW_TREND_VIEW_H,
  pad: BridgeCashflowTrendPad = BRIDGE_CASHFLOW_TREND_PAD,
): BridgeCashflowDailyPlot | null {
  if (series.points.length === 0) return null;
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  if (plotW <= 0 || plotH <= 0) return null;

  let maxExpense = 0;
  for (const point of series.points) {
    if (point.expense > maxExpense) maxExpense = point.expense;
  }
  const avg =
    series.avgPerDay != null && series.avgPerDay > 0 ? series.avgPerDay : null;
  const peak = Math.max(maxExpense, avg ?? 0);
  if (peak <= 0) return null;

  const baselineY = pad.top + plotH;
  const n = series.points.length;
  const slotW = plotW / n;
  const barW = Math.min(Math.max(1.6, slotW * 0.62), 18, slotW * 0.86);
  const barOffset = (slotW - barW) / 2;
  const zeroTick = 1.25;

  const bars: BridgeCashflowDailyBar[] = series.points.map((point, index) => {
    const expense = Number.isFinite(point.expense) ? point.expense : 0;
    const barH =
      expense > 0 ? Math.max(zeroTick, (expense / peak) * plotH) : zeroTick;
    const x = pad.left + index * slotW + barOffset;
    return {
      index,
      day: point.day,
      expense,
      aboveAvg: point.aboveAvg,
      partial: point.partial,
      tone: dailyBarTone(point),
      showLabel: bridgeCashflowDailyShowLabel(point.day, n, index === n - 1),
      x: roundPlot(x),
      y: roundPlot(baselineY - barH),
      width: roundPlot(barW),
      height: roundPlot(barH),
      hitX: roundPlot(pad.left + index * slotW),
      hitY: 0,
      hitWidth: roundPlot(slotW),
      hitHeight: roundPlot(height),
    };
  });

  return {
    width,
    height,
    baselineY: roundPlot(baselineY),
    avgY: avg == null ? null : roundPlot(baselineY - (avg / peak) * plotH),
    bars,
  };
}
