/**
 * Materiality and timing checks for 90-day Ausgaben facts (pure, no LLM).
 */

import {
  type CfoPackActual,
  type CfoPackCategoryMover,
  type CfoPackSpikeRow,
  cfoPackPayeeStem,
  isCfoConsumption,
  isCfoStatementClosing,
  shiftIsoDate,
} from "@/lib/captain/ai/cfo-pack-shared";
import { normalizeBudgetCategory } from "@/lib/captain/budget/budget-categories-shared";

export const EXPENSE_90D_MIN_EUROS = 50;
export const EXPENSE_90D_MIN_SPEND_SHARE = 0.02;
export const EXPENSE_90D_MIN_RELATIVE_INCREASE = 0.3;
export const EXPENSE_90D_MIN_BASELINE_MONTHS = 3;
/**
 * A usual amount under this is pocket change, not a baseline.
 * 100 € vs a 2,50 € median is not a spike.
 */
export const EXPENSE_90D_MIN_MEDIAN_EUROS = 10;
/** Amounts within this share of the median count as the same charge. */
export const EXPENSE_90D_RECURRING_AMOUNT_TOLERANCE = 0.15;

const ONE_OFF_SPIKE_CATEGORIES = new Set(["Donations", "Gifts & Events"]);

/** Weekly, fortnightly, or monthly. Two points are enough only for monthly. */
const RECURRING_CADENCE_BANDS = [
  { minDays: 6, maxDays: 9, minPoints: 3 },
  { minDays: 12, maxDays: 16, minPoints: 3 },
  { minDays: 26, maxDays: 35, minPoints: 2 },
] as const;

export type Expense90dTimingNote = {
  key: "doublePayments";
  /** YYYY-MM of the month with overlapping payments */
  month: string;
};

function monthConsumption(
  actuals: readonly CfoPackActual[],
  asOf: string,
): number {
  const monthStart = `${asOf.slice(0, 7)}-01`;
  let total = 0;
  for (const row of actuals) {
    if (!isCfoConsumption(row)) continue;
    if (row.date < monthStart || row.date > asOf) continue;
    total += row.amount;
  }
  return total;
}

function minMaterialEuros(monthlySpend: number): number {
  return Math.max(
    EXPENSE_90D_MIN_EUROS,
    monthlySpend * EXPENSE_90D_MIN_SPEND_SHARE,
  );
}

function distinctMonthsWithCategorySpend(
  actuals: readonly CfoPackActual[],
  category: string,
  from: string,
  to: string,
): number {
  const months = new Set<string>();
  for (const row of actuals) {
    if (!isCfoConsumption(row)) continue;
    if ((row.category?.trim() || "Other") !== category) continue;
    if (row.date < from || row.date > to) continue;
    months.add(row.date.slice(0, 7));
  }
  return months.size;
}

function categoryPaymentCount(
  actuals: readonly CfoPackActual[],
  category: string,
  from: string,
  to: string,
): number {
  let count = 0;
  for (const row of actuals) {
    if (!isCfoConsumption(row)) continue;
    if ((row.category?.trim() || "Other") !== category) continue;
    if (row.date < from || row.date > to) continue;
    count += 1;
  }
  return count;
}

function paymentsByMonth(
  actuals: readonly CfoPackActual[],
  category: string,
  from: string,
  to: string,
): Map<string, number> {
  const byMonth = new Map<string, number>();
  for (const row of actuals) {
    if (!isCfoConsumption(row)) continue;
    if ((row.category?.trim() || "Other") !== category) continue;
    if (row.date < from || row.date > to) continue;
    const month = row.date.slice(0, 7);
    byMonth.set(month, (byMonth.get(month) ?? 0) + 1);
  }
  return byMonth;
}

function paymentAmountsByMonth(
  actuals: readonly CfoPackActual[],
  category: string,
  from: string,
  to: string,
): Map<string, number[]> {
  const byMonth = new Map<string, number[]>();
  for (const row of actuals) {
    if (!isCfoConsumption(row)) continue;
    if ((row.category?.trim() || "Other") !== category) continue;
    if (row.date < from || row.date > to) continue;
    const month = row.date.slice(0, 7);
    const list = byMonth.get(month);
    if (list) list.push(row.amount);
    else byMonth.set(month, [row.amount]);
  }
  return byMonth;
}

/** Same recurring charge (±2 %) — catch-up / duplicate, not a real raise. */
function amountsLookLikeSameRecurringCharge(
  amounts: readonly number[],
  tolerance = 0.02,
): boolean {
  if (amounts.length < 2) return false;
  const ref = amounts[0];
  if (!(ref > 0)) return false;
  return amounts.every((a) => Math.abs(a - ref) / ref <= tolerance);
}

function medianAmount(amounts: readonly number[]): number | null {
  if (amounts.length === 0) return null;
  const sorted = [...amounts].toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const hi = sorted[mid];
  if (hi == null) return null;
  if (sorted.length % 2 === 0) {
    const lo = sorted[mid - 1];
    if (lo == null) return null;
    return (lo + hi) / 2;
  }
  return hi;
}

/** Prior-window median for a category (catch-up vs real raise). */
function priorWindowMedianAmount(
  actuals: readonly CfoPackActual[],
  category: string,
  from: string,
  to: string,
): number | null {
  const amounts: number[] = [];
  for (const row of actuals) {
    if (!isCfoConsumption(row)) continue;
    if ((row.category?.trim() || "Other") !== category) continue;
    if (row.date < from || row.date > to) continue;
    amounts.push(row.amount);
  }
  return medianAmount(amounts);
}

function amountMatchesPriorMedian(
  amount: number,
  median: number | null,
  tolerance = 0.02,
): boolean {
  if (median == null || !(median > 0) || !(amount > 0)) return false;
  return Math.abs(amount - median) / median <= tolerance;
}

/** Rent/contracts/insurance-like: usually ≤1 payment per month; groceries-like: many. */
function isLowFrequencyRecurringCategory(
  actuals: readonly CfoPackActual[],
  category: string,
  from: string,
  to: string,
): boolean {
  const byMonth = paymentsByMonth(actuals, category, from, to);
  if (byMonth.size === 0) return true;
  let monthsWithTwoOrMore = 0;
  let maxInMonth = 0;
  for (const count of byMonth.values()) {
    if (count >= 2) monthsWithTwoOrMore += 1;
    if (count > maxInMonth) maxInMonth = count;
  }
  if (maxInMonth > 3) return false;
  if (monthsWithTwoOrMore > Math.max(1, Math.floor(byMonth.size * 0.35))) {
    return false;
  }
  return true;
}

export function detectCategoryTimingNote(
  actuals: readonly CfoPackActual[],
  category: string,
  asOf: string,
  mover: CfoPackCategoryMover,
): Expense90dTimingNote | null {
  const currentStart = shiftIsoDate(asOf, -89);
  const prevEnd = shiftIsoDate(currentStart, -1);
  const prevStart = shiftIsoDate(asOf, -179);
  const lowFrequency = isLowFrequencyRecurringCategory(
    actuals,
    category,
    prevStart,
    prevEnd,
  );
  const amountsByMonth = paymentAmountsByMonth(
    actuals,
    category,
    currentStart,
    asOf,
  );
  if (lowFrequency) {
    const priorMedian = priorWindowMedianAmount(
      actuals,
      category,
      prevStart,
      prevEnd,
    );
    for (const [month, amounts] of amountsByMonth) {
      // 2–3 same recurring charges (±2 %) in a month = catch-up / duplicate
      // only when that amount matches the prior-window median (old rent).
      // A raise charged twice (new amount ≠ prior median) must still flag.
      // Cap at 3 so frequent categories (e.g. groceries) still flag as movers.
      if (
        amounts.length >= 2 &&
        amounts.length <= 3 &&
        amountsLookLikeSameRecurringCharge(amounts) &&
        amountMatchesPriorMedian(amounts[0] ?? 0, priorMedian)
      ) {
        return { key: "doublePayments", month };
      }
    }
  }

  if (!lowFrequency) return null;

  const curCount = categoryPaymentCount(actuals, category, currentStart, asOf);
  const prevCount = categoryPaymentCount(actuals, category, prevStart, prevEnd);
  const extraPayments = curCount - prevCount;
  // One or two extra payments vs prior window (catch-up of missed months).
  if (extraPayments < 1 || extraPayments > 2) return null;
  if (mover.previous90 <= 0) return null;
  const ratio = mover.current90 / mover.previous90;
  const maxRatio = 1 + extraPayments * 1.15;
  if (ratio < 1.5 || ratio > Math.max(2.6, maxRatio)) return null;

  const latestMonth = [...amountsByMonth.keys()].sort().at(-1);
  if (latestMonth) {
    return { key: "doublePayments", month: latestMonth };
  }
  return null;
}

export function passesCategoryMoverMateriality(
  actuals: readonly CfoPackActual[],
  asOf: string,
  mover: CfoPackCategoryMover,
): boolean {
  const monthly = monthConsumption(actuals, asOf);
  const minAbs = minMaterialEuros(monthly);
  if (mover.delta < minAbs) return false;
  if (mover.previous90 <= 0) return false;
  if (mover.delta / mover.previous90 < EXPENSE_90D_MIN_RELATIVE_INCREASE) {
    return false;
  }
  const currentStart = shiftIsoDate(asOf, -89);
  const prevEnd = shiftIsoDate(currentStart, -1);
  const prevStart = shiftIsoDate(asOf, -179);
  const baselineMonths = distinctMonthsWithCategorySpend(
    actuals,
    mover.category,
    prevStart,
    prevEnd,
  );
  if (baselineMonths < EXPENSE_90D_MIN_BASELINE_MONTHS) return false;
  if (detectCategoryTimingNote(actuals, mover.category, asOf, mover) != null) {
    return false;
  }
  return true;
}

function distinctMonthsWithPayeeStem(
  actuals: readonly CfoPackActual[],
  stem: string,
  from: string,
  to: string,
): number {
  const months = new Set<string>();
  for (const row of actuals) {
    if (!isCfoConsumption(row)) continue;
    if (row.date < from || row.date >= to) continue;
    if (cfoPackPayeeStem(row.payee) !== stem) continue;
    months.add(row.date.slice(0, 7));
  }
  return months.size;
}

function isOneOffSpikeCategory(category: string): boolean {
  const canonical = normalizeBudgetCategory(category, "expense");
  return ONE_OFF_SPIKE_CATEGORIES.has(canonical);
}

export function passesSpikeMateriality(
  actuals: readonly CfoPackActual[],
  asOf: string,
  spike: CfoPackSpikeRow,
): boolean {
  if (isOneOffSpikeCategory(spike.category)) return false;
  const medianAmount = spike.medianBaseline;
  if (medianAmount == null || !Number.isFinite(medianAmount)) return false;
  if (medianAmount < EXPENSE_90D_MIN_MEDIAN_EUROS) return false;
  const monthly = monthConsumption(actuals, asOf);
  const minAbs = minMaterialEuros(monthly);
  if (spike.amount < minAbs) return false;
  const delta = spike.amount - medianAmount;
  if (delta < minAbs) return false;
  if (spike.amount / medianAmount < 1 + EXPENSE_90D_MIN_RELATIVE_INCREASE) {
    return false;
  }
  const monthStart = `${asOf.slice(0, 7)}-01`;
  const baselineStart = shiftIsoDate(monthStart, -89);
  const stem = cfoPackPayeeStem(spike.payee);
  const baselineMonths = distinctMonthsWithPayeeStem(
    actuals,
    stem,
    baselineStart,
    monthStart,
  );
  if (baselineMonths < EXPENSE_90D_MIN_BASELINE_MONTHS) return false;
  return true;
}

export function expense90dQuarterStart(asOf: string): string {
  const year = Number(asOf.slice(0, 4));
  const month = Number(asOf.slice(5, 7));
  const quarterIndex = Math.floor((month - 1) / 3);
  const qStartMonth = quarterIndex * 3 + 1;
  return `${year}-${String(qStartMonth).padStart(2, "0")}-01`;
}

function daysBetweenIso(from: string, to: string): number {
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  const start = Date.UTC(fy ?? 1970, (fm ?? 1) - 1, fd ?? 1);
  const end = Date.UTC(ty ?? 1970, (tm ?? 1) - 1, td ?? 1);
  return Math.round((end - start) / 86_400_000);
}

function quarterBookingsByDate(
  actuals: readonly CfoPackActual[],
  asOf: string,
  payee: string,
): Map<string, number[]> {
  const start = expense90dQuarterStart(asOf);
  const stem = cfoPackPayeeStem(payee);
  const byDate = new Map<string, number[]>();
  for (const row of actuals) {
    if (!isCfoConsumption(row) || isCfoStatementClosing(row.payee)) continue;
    if (row.date < start || row.date > asOf) continue;
    if (cfoPackPayeeStem(row.payee) !== stem) continue;
    const list = byDate.get(row.date) ?? [];
    list.push(row.amount);
    byDate.set(row.date, list);
  }
  return byDate;
}

/** Category with the most spend for this payee in the current quarter. */
export function dominantQuarterCategory(
  actuals: readonly CfoPackActual[],
  asOf: string,
  payee: string,
): string | null {
  const start = expense90dQuarterStart(asOf);
  const stem = cfoPackPayeeStem(payee);
  const totals = new Map<string, number>();
  for (const row of actuals) {
    if (!isCfoConsumption(row) || isCfoStatementClosing(row.payee)) continue;
    if (row.date < start || row.date > asOf) continue;
    if (cfoPackPayeeStem(row.payee) !== stem) continue;
    const category = row.category?.trim() || "Other";
    totals.set(category, (totals.get(category) ?? 0) + row.amount);
  }
  let best: string | null = null;
  let bestAmount = -1;
  for (const [category, amount] of totals) {
    if (amount > bestAmount) {
      best = category;
      bestAmount = amount;
    }
  }
  return best;
}

/**
 * True only when this quarter's charges share one cadence band
 * (weekly, fortnightly, or monthly) and a similar amount.
 * Many irregular purchases at one merchant are not a subscription.
 */
export function passesNewRecurringCadence(
  actuals: readonly CfoPackActual[],
  asOf: string,
  payee: string,
): boolean {
  const byDate = quarterBookingsByDate(actuals, asOf, payee);
  const dates = [...byDate.keys()].sort();
  if (dates.length < 2) return false;
  for (const amounts of byDate.values()) {
    if (amounts.length !== 1) return false;
  }
  const amounts = dates.map((date) => byDate.get(date)?.[0] ?? 0);
  const usual = medianAmount(amounts);
  if (usual == null || !(usual > 0)) return false;
  const similarAmount = amounts.every(
    (amount) =>
      Math.abs(amount - usual) / usual <=
      EXPENSE_90D_RECURRING_AMOUNT_TOLERANCE,
  );
  if (!similarAmount) return false;
  const intervals: number[] = [];
  for (let index = 1; index < dates.length; index += 1) {
    const prev = dates[index - 1];
    const next = dates[index];
    if (!prev || !next) return false;
    intervals.push(daysBetweenIso(prev, next));
  }
  return RECURRING_CADENCE_BANDS.some(
    (band) =>
      dates.length >= band.minPoints &&
      intervals.every((days) => days >= band.minDays && days <= band.maxDays),
  );
}
