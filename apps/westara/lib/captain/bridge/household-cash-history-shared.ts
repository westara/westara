/**
 * Household cash path for the Übersicht line, for the days before the
 * first AUM snapshot. Those days are cash only — the invested book is
 * not known yet and must not be copied backward. A transfer pair whose
 * cash legs are all income or all expense is not money moving.
 */

import { isCashAccountType } from "@/lib/captain/accounts/logbook-defaults-shared";
import {
  type AumTapePoint,
  type BridgeLiveAumTapeSplit,
  overlayLiveBridgeAumTape,
} from "@/lib/captain/bridge/family-wealth-shared";
import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";

export type HouseholdCashBooking = {
  date: string;
  amount: number;
  flow: string;
  category: string;
  transferPairId: string | null;
  splitRole: string | null;
  accountType: string;
};

/** One calendar day of signed cash (income +, expense −). */
export type HouseholdCashFlowDay = {
  date: string;
  signed: number;
};

function money2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Trailing year of civil dates, noon-UTC so the day does not slip. */
export function addBridgeIsoDays(ymd: string, days: number): string {
  const parsed = new Date(`${ymd}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return ymd;
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

export function bridgeCashHistoryStartYmd(todayYmd: string): string {
  return addBridgeIsoDays(todayYmd, -365);
}

function isoDay(value: string): string {
  return value.slice(0, 10);
}

/**
 * Bank-cash bookings that move household cash.
 * Split identity rows repeat the bank total. Unpaired Kontotransfer has
 * no other leg in the book, so it must not draw wealth out of the line.
 * A paired transfer stays: both cash legs net, and a depot leg is real cash.
 */
export function householdCashHistoryKeepsBooking(
  row: HouseholdCashBooking,
): boolean {
  if (row.splitRole === "identity") return false;
  if (!isCashAccountType(row.accountType)) return false;
  if (row.flow !== "income" && row.flow !== "expense") return false;
  if (!row.transferPairId && isBudgetAccountTransferCategory(row.category)) {
    return false;
  }
  return Number.isFinite(row.amount);
}

function signedCashAmount(row: HouseholdCashBooking): number | null {
  if (!householdCashHistoryKeepsBooking(row)) return null;
  if (row.flow === "income") return row.amount;
  if (row.flow === "expense") return -row.amount;
  return null;
}

/**
 * Cash-only transfer pairs that never change direction. Two giro inflows
 * with one pair id are not a transfer. A cash leg beside a depot leg stays.
 */
export function brokenCashTransferPairIds(
  rows: readonly HouseholdCashBooking[],
): Set<string> {
  const byPair = new Map<
    string,
    { flows: Set<string>; cashCount: number; otherCount: number }
  >();
  for (const row of rows) {
    if (row.splitRole === "identity") continue;
    if (!row.transferPairId) continue;
    if (row.flow !== "income" && row.flow !== "expense") continue;
    if (!isBudgetAccountTransferCategory(row.category)) continue;
    const group = byPair.get(row.transferPairId) ?? {
      flows: new Set<string>(),
      cashCount: 0,
      otherCount: 0,
    };
    if (isCashAccountType(row.accountType)) {
      group.cashCount += 1;
      group.flows.add(row.flow);
    } else {
      group.otherCount += 1;
    }
    byPair.set(row.transferPairId, group);
  }
  const broken = new Set<string>();
  for (const [pairId, group] of byPair) {
    if (group.otherCount > 0 || group.cashCount < 2) continue;
    if (group.flows.size < 2) broken.add(pairId);
  }
  return broken;
}

/** Group kept bookings into signed calendar days. */
export function householdCashFlowDays(
  rows: readonly HouseholdCashBooking[],
): HouseholdCashFlowDay[] {
  const byDate = new Map<string, number>();
  const brokenPairs = brokenCashTransferPairIds(rows);
  for (const row of rows) {
    if (row.transferPairId && brokenPairs.has(row.transferPairId)) continue;
    const signed = signedCashAmount(row);
    if (signed == null || signed === 0) continue;
    const date = isoDay(row.date);
    if (date.length < 10) continue;
    byDate.set(date, money2((byDate.get(date) ?? 0) + signed));
  }
  return [...byDate.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .flatMap(([date, signed]) => (signed === 0 ? [] : [{ date, signed }]));
}

function finiteNumber(value: number | null | undefined): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value;
}

function earliestCashAnchor(
  tape: readonly AumTapePoint[],
): { date: string; cash: number } | null {
  let best: { date: string; cash: number } | null = null;
  for (const point of tape) {
    if (!point.date) continue;
    const cash = finiteNumber(point.cashAum);
    if (cash == null) continue;
    if (!best || point.date < best.date) {
      best = { date: point.date, cash };
    }
  }
  return best;
}

/**
 * Insert end-of-day cash for each civil day from the first kept booking
 * through the day before the first cash snapshot. Quiet days hold.
 * `balance(D) = anchorCash − flows after D up to and including the anchor day.`
 */
export function prependHouseholdCashHistory(
  tape: readonly AumTapePoint[],
  flows: readonly HouseholdCashFlowDay[],
  todayYmd: string,
): AumTapePoint[] {
  if (tape.length === 0) return [];
  const anchor = earliestCashAnchor(tape);
  if (!anchor) return tape.slice();

  const historyStart = bridgeCashHistoryStartYmd(todayYmd);
  const lastSynthetic = addBridgeIsoDays(anchor.date, -1);
  if (lastSynthetic < historyStart) return tape.slice();

  const byDate = new Map<string, number>();
  let firstFlow: string | null = null;
  for (const flow of flows) {
    const date = isoDay(flow.date);
    if (date < historyStart || date > anchor.date) continue;
    if (!Number.isFinite(flow.signed) || flow.signed === 0) continue;
    byDate.set(date, money2((byDate.get(date) ?? 0) + flow.signed));
    if (firstFlow == null || date < firstFlow) firstFlow = date;
  }
  if (firstFlow == null) return tape.slice();

  // One day before the first booking, so that day's move is a step on the
  // line instead of being swallowed by the first end-of-day point.
  const opening = addBridgeIsoDays(firstFlow, -1);
  const start = opening < historyStart ? historyStart : opening;
  if (start > lastSynthetic) return tape.slice();

  const taken = new Set(
    tape.map((point) => point.date).filter((date): date is string => !!date),
  );
  const dates: string[] = [];
  let cursor = start;
  while (cursor <= lastSynthetic && dates.length < 400) {
    if (!taken.has(cursor)) dates.push(cursor);
    const next = addBridgeIsoDays(cursor, 1);
    if (next <= cursor) break;
    cursor = next;
  }
  if (dates.length === 0) return tape.slice();

  const cashByIndex: number[] = [];
  let running = byDate.get(anchor.date) ?? 0;
  for (let i = dates.length - 1; i >= 0; i -= 1) {
    cashByIndex[i] = money2(anchor.cash - running);
    const day = dates[i];
    if (day) running = money2(running + (byDate.get(day) ?? 0));
  }

  const synthetic: AumTapePoint[] = [];
  for (let i = 0; i < dates.length; i += 1) {
    const date = dates[i];
    const cash = cashByIndex[i];
    if (!date || cash == null) continue;
    synthetic.push({
      date,
      cashAum: cash,
      investedAum: null,
      totalAum: cash,
      cashHistory: true,
    });
  }

  return [...synthetic, ...tape].sort((a, b) =>
    (a.date ?? "").localeCompare(b.date ?? ""),
  );
}

/**
 * Übersicht tape. Live cash pins today. Bookings fill cash days before
 * the first cash snapshot. Those days are not a securities mark.
 */
export function composeBridgeAumTape(
  series: readonly AumTapePoint[],
  live: BridgeLiveAumTapeSplit | undefined,
  flows: readonly HouseholdCashFlowDay[],
  todayYmd: string,
): AumTapePoint[] {
  return prependHouseholdCashHistory(
    overlayLiveBridgeAumTape(series, live, todayYmd),
    flows,
    todayYmd,
  );
}
