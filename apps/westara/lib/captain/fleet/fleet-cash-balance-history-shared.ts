/** Cash balance-over-time from logbook events — client-safe. */

import { transactionQuantityDelta } from "@/lib/captain/reports/logbook-shared";

export type CashBalanceEvent = {
  transactionDate: string;
  transactionType: string;
  quantity: number;
};

export type CashBalancePoint = {
  date: string;
  balance: number;
};

export const CASH_BALANCE_HISTORY_DAYS = 90;

function normalizeEventDate(transactionDate: string): string {
  const trimmed = transactionDate.trim();
  if (trimmed.length >= 10) return trimmed.slice(0, 10);
  return trimmed;
}

function compareEventDates(a: CashBalanceEvent, b: CashBalanceEvent): number {
  const dateCmp = normalizeEventDate(a.transactionDate).localeCompare(
    normalizeEventDate(b.transactionDate),
  );
  if (dateCmp !== 0) return dateCmp;
  return a.transactionDate.localeCompare(b.transactionDate);
}

function replayBalanceAfterEvent(
  balance: number,
  event: CashBalanceEvent,
): number {
  if (event.transactionType === "opening_balance") {
    return event.quantity;
  }
  if (event.transactionType === "stock_split") {
    return balance;
  }
  const delta = transactionQuantityDelta(event.transactionType, event.quantity);
  return balance + delta;
}

function windowStartIso(referenceDate: string, windowDays: number): string {
  const refMs = Date.parse(`${referenceDate}T12:00:00.000Z`);
  if (Number.isNaN(refMs)) return referenceDate;
  return new Date(refMs - windowDays * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Chronological balance across the whole window.
 * Earlier bookings set the level at the window start so a quiet book
 * still draws a flat saldo, not a two-day zoom.
 */
export function buildCashBalanceHistory(
  events: CashBalanceEvent[],
  options?: {
    windowDays?: number;
    referenceDate?: string;
    currentBalance?: number;
  },
): CashBalancePoint[] {
  const windowDays = options?.windowDays ?? CASH_BALANCE_HISTORY_DAYS;
  const referenceDate =
    options?.referenceDate ?? new Date().toISOString().slice(0, 10);
  const refMs = Date.parse(`${referenceDate}T12:00:00.000Z`);
  const windowStartMs = refMs - windowDays * 86_400_000;
  const windowStart = windowStartIso(referenceDate, windowDays);

  const sorted = [...events].sort(compareEventDates);
  let balance = 0;
  let enteringWindow: number | null = null;
  const points: CashBalancePoint[] = [];
  let firstInWindowType: string | null = null;

  for (const event of sorted) {
    const date = normalizeEventDate(event.transactionDate);
    const eventMs = Date.parse(`${date}T12:00:00.000Z`);
    if (!Number.isNaN(eventMs) && eventMs < windowStartMs) {
      balance = replayBalanceAfterEvent(balance, event);
      enteringWindow = balance;
      continue;
    }
    const next = replayBalanceAfterEvent(balance, event);
    if (Number.isNaN(eventMs) || eventMs > refMs) {
      balance = next;
      continue;
    }
    if (firstInWindowType == null) firstInWindowType = event.transactionType;
    balance = next;
    points.push({ date, balance });
  }

  const currentBalance =
    options?.currentBalance !== undefined ? options.currentBalance : balance;
  const endBalance = Number.isFinite(currentBalance) ? currentBalance : balance;

  const startBalance =
    enteringWindow ??
    (points.length === 0
      ? endBalance
      : firstInWindowType === "opening_balance"
        ? (points[0]?.balance ?? endBalance)
        : 0);

  const series: CashBalancePoint[] = [
    { date: windowStart, balance: startBalance },
    ...points,
  ];

  if (Number.isFinite(endBalance)) {
    const last = series.at(-1);
    if (!last || last.date !== referenceDate || last.balance !== endBalance) {
      series.push({ date: referenceDate, balance: endBalance });
    }
  }

  return dedupeCashBalancePoints(series);
}

function money2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * A cash book that is only the bank snapshot. Istwerte are the movements;
 * the opening row is the saldo after bookings on that day, not a flat path.
 */
export function logbookCashHistoryIsSnapshotOnly(
  events: readonly CashBalanceEvent[],
): boolean {
  return events.every(
    (event) =>
      event.transactionType === "opening_balance" ||
      event.transactionType === "stock_split",
  );
}

/** Latest snapshot. Later openings replace earlier ones. */
export function latestCashOpening(
  events: readonly CashBalanceEvent[],
): { date: string; quantity: number } | null {
  let best: { date: string; quantity: number } | null = null;
  for (const event of events) {
    if (event.transactionType !== "opening_balance") continue;
    const date = normalizeEventDate(event.transactionDate);
    if (!best || date >= best.date) {
      best = { date, quantity: event.quantity };
    }
  }
  return best;
}

export type CashActualDelta = {
  date: string;
  /** Income positive, expense negative. */
  signed: number;
};

/**
 * Saldo path when the logbook only stores the bank snapshot.
 * `endBalance` is the saldo after bookings on `endDate`.
 * Bookings inside the window are walked back from that snapshot,
 * so a quiet snapshot still draws the real Giro path.
 */
export function buildAnchoredCashBalanceHistory(
  deltas: readonly CashActualDelta[],
  options: {
    endBalance: number;
    endDate: string;
    windowDays?: number;
    referenceDate?: string;
  },
): CashBalancePoint[] {
  const windowDays = options.windowDays ?? CASH_BALANCE_HISTORY_DAYS;
  const referenceDate =
    options.referenceDate ?? new Date().toISOString().slice(0, 10);
  const endDate = normalizeEventDate(options.endDate);
  const windowStart = windowStartIso(referenceDate, windowDays);
  const endBalance = money2(options.endBalance);

  const byDate = new Map<string, number>();
  for (const delta of deltas) {
    if (!Number.isFinite(delta.signed)) continue;
    const date = normalizeEventDate(delta.date);
    byDate.set(date, money2((byDate.get(date) ?? 0) + delta.signed));
  }

  let anchored = 0;
  let carriedAfterSnapshot = 0;
  for (const [date, signed] of byDate) {
    if (date >= windowStart && date <= endDate) {
      anchored = money2(anchored + signed);
    } else if (endDate < windowStart && date > endDate && date < windowStart) {
      carriedAfterSnapshot = money2(carriedAfterSnapshot + signed);
    }
  }

  let balance =
    endDate < windowStart
      ? money2(endBalance + carriedAfterSnapshot)
      : money2(endBalance - anchored);

  const series: CashBalancePoint[] = [{ date: windowStart, balance }];
  const days = [...byDate.keys()]
    .filter((date) => date >= windowStart && date <= referenceDate)
    .sort((a, b) => a.localeCompare(b));

  for (const date of days) {
    balance = money2(balance + (byDate.get(date) ?? 0));
    series.push({ date, balance });
  }

  const last = series.at(-1);
  if (!last || last.date !== referenceDate) {
    series.push({ date: referenceDate, balance });
  }

  return dedupeCashBalancePoints(series);
}

function dedupeCashBalancePoints(
  points: CashBalancePoint[],
): CashBalancePoint[] {
  const out: CashBalancePoint[] = [];
  for (const point of points) {
    const prev = out.at(-1);
    if (prev && prev.date === point.date) {
      out[out.length - 1] = point;
    } else {
      out.push(point);
    }
  }
  return out;
}

/** Area charts need at least two points — pad with a flat prior day when needed. */
export function ensureCashBalanceChartPoints(
  points: CashBalancePoint[],
): CashBalancePoint[] {
  if (points.length >= 2) return points;
  if (points.length === 1) {
    const only = points[0];
    const priorDate = shiftIsoDate(only.date, -1);
    return [
      { date: priorDate, balance: only.balance },
      { date: only.date, balance: only.balance },
    ];
  }
  return points;
}

function shiftIsoDate(isoDate: string, dayDelta: number): string {
  const ms = Date.parse(`${isoDate}T12:00:00.000Z`);
  if (Number.isNaN(ms)) return isoDate;
  return new Date(ms + dayDelta * 86_400_000).toISOString().slice(0, 10);
}

export function cashBalancePeriodChange(
  points: CashBalancePoint[],
): number | null {
  if (points.length < 2) return null;
  const first = points[0]?.balance ?? 0;
  const last = points[points.length - 1]?.balance ?? 0;
  if (!Number.isFinite(first) || first === 0) return null;
  return (last - first) / first;
}
