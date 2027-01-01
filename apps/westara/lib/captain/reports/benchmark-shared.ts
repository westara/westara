import { bookedAmountInBase } from "@/lib/captain/ledger/booked-base-amount-shared";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/cash-symbol-shared";

/**
 * Index tab — your wealth next to an index ETF. Pure and client-safe.
 *
 * Start: on the first night of the window, your Finanzwerte (listed
 * securities, Bitcoin BTC, Bitcoin XBT) go into the ETF at that day's close.
 * Then every euro that went in or out of Finanzwerte (buys, sales,
 * transfers, dividends paid out) goes in or out of the ETF on the same day.
 * Cash, home and loans stay as they are, so the wealth line only swaps
 * Finanzwerte for the ETF.
 *
 * Historical illustration only: not a forecast and not investment advice.
 */

/** Accumulating Xetra ETFs (EUR), so the fund reinvests its own dividends. */
export const BENCHMARK_INDEXES = [
  { id: "msciWorld", symbol: "EUNL.DE", ticker: "EUNL" },
  { id: "sp500", symbol: "SXR8.DE", ticker: "SXR8" },
  { id: "dax", symbol: "EXS1.DE", ticker: "EXS1" },
] as const;

export type BenchmarkIndex = (typeof BENCHMARK_INDEXES)[number];
export type BenchmarkIndexId = BenchmarkIndex["id"];

export const BENCHMARK_INDEX_IDS: readonly BenchmarkIndexId[] =
  BENCHMARK_INDEXES.map((index) => index.id);

/** ETF quotes are EUR, so the comparison only runs on EUR books for now. */
export const BENCHMARK_CURRENCY = "EUR";

/** Fewer stored bars than this: treat the index tape as not loaded yet. */
export const BENCHMARK_MIN_BARS = 20;

/**
 * Weekdays without a close between the newest close and the last night (or the
 * last close due by today), from which the page says the index side runs on an
 * old price. Weekends never
 * count; 5 covers Xetra's longest closure (24–26 Dec on weekdays, or Good
 * Friday plus Easter Monday) plus one close not fetched yet. The tape
 * refreshes as soon as it misses one weekday (`benchmarkHistoryIsStale`), so
 * the note only shows when that refresh keeps failing.
 */
export const BENCHMARK_INDEX_BEHIND_DAYS = 5;

/** Which line the chart draws. The cards always compare Finanzwerte. */
export const BENCHMARK_SCOPES = ["wealth", "invested"] as const;
export type BenchmarkScope = (typeof BENCHMARK_SCOPES)[number];

export const BENCHMARK_WINDOWS = ["3m", "ytd", "1y"] as const;
export type BenchmarkWindow = (typeof BENCHMARK_WINDOWS)[number];

export type BenchmarkBar = { date: string; close: number };

/** One night of the wealth tape, in the base currency. */
export type BenchmarkWealthPoint = {
  date: string;
  /** Marked book: cash plus Finanzwerte, as Übersicht draws it. */
  total: number;
  /** Finanzwerte: listed securities, Bitcoin BTC and Bitcoin XBT. */
  invested: number;
};

/** Net money into Finanzwerte on one day: positive in, negative out. */
export type BenchmarkFlow = { date: string; amount: number };

export type BenchmarkChartPoint = {
  date: string;
  yours: number;
  index: number;
};

export type BenchmarkSummary = {
  /** First and last night of the window. */
  from: string;
  to: string;
  /** Date of the index close the last night was valued at (≤ `to`). */
  indexTo: string;
  /** Finanzwerte on the first night: the ETF side starts with this. */
  startValue: number;
  yoursEnd: number;
  indexEnd: number;
  moneyIn: number;
  moneyOut: number;
  /** Market change: end − start − money in + money out. */
  yoursGain: number;
  indexGain: number;
  /** Your Finanzwerte minus the ETF side, on the last night. */
  difference: number;
  /** Euros the ETF side could not pay out because it held less. */
  shortfall: number;
  /** Transfers in the window without a value, so they are not mirrored. */
  unvalued: number;
};

export type BenchmarkComparison =
  | { kind: "noWealth" }
  | { kind: "noIndex" }
  | {
      kind: "ok";
      points: BenchmarkChartPoint[];
      summary: BenchmarkSummary;
    };

export type BenchmarkReportData =
  | { kind: "currency"; baseCurrency: string }
  | {
      kind: "ready";
      wealth: BenchmarkWealthPoint[];
      flows: BenchmarkFlow[];
      /** Dates of transfers without a value, one entry per booking. */
      unvaluedDates: string[];
      bars: Record<BenchmarkIndexId, BenchmarkBar[]>;
      /** The captain's calendar day the report was built on. */
      today: string;
    };

const YMD_LENGTH = 10;
const YMD_PATTERN = /^\d{4}-\d{2}-\d{2}/;
/** Net flows below half a cent are noise from rounding. */
const FLOW_EPSILON = 0.005;

function ymd(date: string): string | null {
  return YMD_PATTERN.test(date) ? date.slice(0, YMD_LENGTH) : null;
}

/** Usable bars, oldest first, one per day (the later row wins). */
export function normalizeBenchmarkBars(
  bars: readonly BenchmarkBar[],
): BenchmarkBar[] {
  const byDate = new Map<string, number>();
  for (const bar of bars) {
    const date = ymd(bar.date);
    if (!date || !Number.isFinite(bar.close) || bar.close <= 0) continue;
    byDate.set(date, bar.close);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, close]) => ({ date, close }));
}

/**
 * Bar on `date`, or the last trading day before it (weekend, holiday).
 * Null before the first bar. `bars` must be normalized.
 */
export function benchmarkBarOnOrBefore(
  bars: readonly BenchmarkBar[],
  date: string,
): BenchmarkBar | null {
  let lo = 0;
  let hi = bars.length - 1;
  let found: BenchmarkBar | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const bar = bars[mid];
    if (!bar) break;
    if (bar.date <= date) {
      found = bar;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** Close of {@link benchmarkBarOnOrBefore}. */
export function benchmarkCloseOnOrBefore(
  bars: readonly BenchmarkBar[],
  date: string,
): number | null {
  return benchmarkBarOnOrBefore(bars, date)?.close ?? null;
}

/** Weekdays after `from`, up to and including `to`. Weekends never count. */
function weekdaysAfter(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
  let weekdays = 0;
  const day = new Date(start);
  while (day.getTime() < end) {
    day.setUTCDate(day.getUTCDate() + 1);
    const weekday = day.getUTCDay();
    if (weekday !== 0 && weekday !== 6) weekdays += 1;
  }
  return weekdays;
}

/**
 * Weekdays after the index close used on the last night, up to and including
 * that night: closes the tape is missing, holidays included. Weekends never
 * count. {@link BENCHMARK_INDEX_BEHIND_DAYS} or more means it is behind.
 */
export function benchmarkIndexDaysBehind(
  summary: Pick<BenchmarkSummary, "to" | "indexTo">,
): number {
  return weekdaysAfter(summary.indexTo, summary.to);
}

/**
 * Date the ETF closes stop at when they are behind, else null. Behind means
 * behind the last wealth night, or behind today: when the wealth tape stopped
 * on the same old date, comparing the two with each other shows nothing.
 * `lastBarDate` is the newest stored close, which may be later than `indexTo`.
 */
export function benchmarkIndexBehindSince(input: {
  summary: Pick<BenchmarkSummary, "to" | "indexTo">;
  lastBarDate: string | null;
  today: string;
}): string | null {
  if (benchmarkIndexDaysBehind(input.summary) >= BENCHMARK_INDEX_BEHIND_DAYS) {
    return input.summary.indexTo;
  }
  const expected = benchmarkExpectedCloseDate(input.today);
  if (!expected || !input.lastBarDate) return null;
  return weekdaysAfter(input.lastBarDate, expected) >=
    BENCHMARK_INDEX_BEHIND_DAYS
    ? input.lastBarDate
    : null;
}

/** Finite nights, oldest first, one per day (the later row wins). */
export function normalizeBenchmarkWealth(
  points: readonly BenchmarkWealthPoint[],
): BenchmarkWealthPoint[] {
  const byDate = new Map<string, BenchmarkWealthPoint>();
  for (const point of points) {
    const date = ymd(point.date);
    if (!date) continue;
    if (!Number.isFinite(point.total) || !Number.isFinite(point.invested)) {
      continue;
    }
    byDate.set(date, { date, total: point.total, invested: point.invested });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** One net flow per day, oldest first. Days that net to zero are dropped. */
export function normalizeBenchmarkFlows(
  flows: readonly BenchmarkFlow[],
): BenchmarkFlow[] {
  const byDate = new Map<string, number>();
  for (const flow of flows) {
    const date = ymd(flow.date);
    if (!date || !Number.isFinite(flow.amount)) continue;
    byDate.set(date, (byDate.get(date) ?? 0) + flow.amount);
  }
  return [...byDate.entries()]
    .filter(([, amount]) => Math.abs(amount) >= FLOW_EPSILON)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, amount]) => ({ date, amount }));
}

/** Same day `months` earlier, clamped to the month's end (31.05 → 28.02). */
function monthsBefore(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 - months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target.toISOString().slice(0, YMD_LENGTH);
}

/**
 * Earliest night a window may start on, counted back from the last night.
 * Year to date starts on 31 December, so the first move of the year counts.
 */
export function benchmarkWindowStart(
  window: BenchmarkWindow,
  lastDate: string,
): string {
  if (window === "3m") return monthsBefore(lastDate, 3);
  if (window === "1y") return monthsBefore(lastDate, 12);
  return `${Number(lastDate.slice(0, 4)) - 1}-12-31`;
}

type IndexSide = {
  units: number;
  moneyIn: number;
  moneyOut: number;
  shortfall: number;
};

/** Same euros in or out of the ETF at that day's close. Never goes short. */
function mirrorFlow(side: IndexSide, amount: number, close: number): void {
  if (amount > 0) {
    side.units += amount / close;
    side.moneyIn += amount;
    return;
  }
  const out = -amount;
  const paid = Math.min(out, side.units * close);
  side.units = Math.max(0, side.units - paid / close);
  side.moneyOut += out;
  side.shortfall += out - paid;
}

function chartPoint(
  night: BenchmarkWealthPoint,
  indexValue: number,
  scope: BenchmarkScope,
): BenchmarkChartPoint {
  if (scope === "invested") {
    return { date: night.date, yours: night.invested, index: indexValue };
  }
  return {
    date: night.date,
    yours: night.total,
    index: night.total - night.invested + indexValue,
  };
}

/**
 * Replay one window. `wealth`, `flows` and `bars` must be normalized.
 * The window starts on its first night that has an index close on or before
 * it. Flows on that night are already in its value, so mirroring starts the
 * day after. Flows after the last night wait for the next snapshot.
 */
export function compareWithIndex(input: {
  wealth: readonly BenchmarkWealthPoint[];
  flows: readonly BenchmarkFlow[];
  unvaluedDates?: readonly string[];
  bars: readonly BenchmarkBar[];
  scope: BenchmarkScope;
  window: BenchmarkWindow;
}): BenchmarkComparison {
  const last = input.wealth[input.wealth.length - 1];
  if (!last || input.wealth.length < 2) return { kind: "noWealth" };

  const earliest = benchmarkWindowStart(input.window, last.date);
  const nights: {
    night: BenchmarkWealthPoint;
    close: number;
    closeDate: string;
  }[] = [];
  for (const night of input.wealth) {
    if (night.date < earliest) continue;
    const bar = benchmarkBarOnOrBefore(input.bars, night.date);
    if (bar) nights.push({ night, close: bar.close, closeDate: bar.date });
  }
  const first = nights[0];
  const end = nights[nights.length - 1];
  if (!first || !end || nights.length < 2) return { kind: "noIndex" };

  const side: IndexSide = {
    units: Math.max(0, first.night.invested) / first.close,
    moneyIn: 0,
    moneyOut: 0,
    shortfall: 0,
  };
  const flows = input.flows.filter(
    (flow) => flow.date > first.night.date && flow.date <= end.night.date,
  );
  let next = 0;
  const points = nights.map(({ night, close }) => {
    for (; next < flows.length; next++) {
      const flow = flows[next];
      if (!flow || flow.date > night.date) break;
      const flowClose = benchmarkCloseOnOrBefore(input.bars, flow.date);
      if (flowClose != null) mirrorFlow(side, flow.amount, flowClose);
    }
    return chartPoint(night, side.units * close, input.scope);
  });

  const startValue = first.night.invested;
  const indexEnd = side.units * end.close;
  const yoursNet = side.moneyIn - side.moneyOut;
  const indexNet = yoursNet + side.shortfall;
  const unvalued = (input.unvaluedDates ?? []).filter(
    (date) => date > first.night.date && date <= end.night.date,
  ).length;

  return {
    kind: "ok",
    points,
    summary: {
      from: first.night.date,
      to: end.night.date,
      indexTo: end.closeDate,
      startValue,
      yoursEnd: end.night.invested,
      indexEnd,
      moneyIn: side.moneyIn,
      moneyOut: side.moneyOut,
      yoursGain: end.night.invested - startValue - yoursNet,
      indexGain: indexEnd - startValue - indexNet,
      difference: end.night.invested - indexEnd,
      shortfall: side.shortfall,
      unvalued,
    },
  };
}

/**
 * Newest close that should be on file today: the last weekday before
 * `today` (today's own close may not be out yet). Null on a bad date.
 */
export function benchmarkExpectedCloseDate(today: string): string | null {
  const ms = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(ms)) return null;
  const date = new Date(ms);
  do {
    date.setUTCDate(date.getUTCDate() - 1);
  } while (date.getUTCDay() === 0 || date.getUTCDay() === 6);
  return date.toISOString().slice(0, YMD_LENGTH);
}

/**
 * Whether the stored tape should be fetched again: too short, or it misses
 * the last weekday's close. On an exchange holiday that close never comes;
 * the hourly retry cooldown keeps that cheap.
 */
export function benchmarkHistoryIsStale(input: {
  barCount: number;
  lastBarDate: string | null;
  today: string;
  minBars: number;
}): boolean {
  if (input.barCount < input.minBars || !input.lastBarDate) return true;
  const expected = benchmarkExpectedCloseDate(input.today);
  if (!expected || !YMD_PATTERN.test(input.lastBarDate)) return true;
  return input.lastBarDate.slice(0, YMD_LENGTH) < expected;
}

/**
 * Days of history to ask for when catching up from `lastBarDate`: enough to
 * reach back past the newest stored bar, at least `minDays`, at most
 * `maxDays`. Without a stored bar the full `maxDays`.
 */
export function benchmarkCatchUpDays(input: {
  lastBarDate: string | null;
  today: string;
  minDays: number;
  maxDays: number;
}): number {
  const last = input.lastBarDate
    ? Date.parse(`${input.lastBarDate}T00:00:00Z`)
    : Number.NaN;
  const today = Date.parse(`${input.today}T00:00:00Z`);
  if (!Number.isFinite(last) || !Number.isFinite(today)) return input.maxDays;
  // Calendar days cover the trading days in between with room to spare.
  const gap = Math.ceil((today - last) / 86_400_000) + 1;
  return Math.min(input.maxDays, Math.max(input.minDays, gap));
}

/** Bookings that move money in or out of Finanzwerte. */
export const BENCHMARK_TRANSACTION_TYPES = [
  "buy",
  "sell",
  "dividend",
  "transfer_in",
  "transfer_out",
  "opening_balance",
] as const;

/** One logbook row as the loader reads it (amounts in base currency). */
export type BenchmarkLogbookRow = {
  accountType: string | null;
  symbol: string;
  transactionType: string;
  transactionDate: string;
  /** Shares or coins moved. Pairs a transfer out with its transfer in. */
  quantity: number | null;
  amountEur: number;
  /** Booking currency and its rate to base; fee and tax are in it. */
  currency: string | null;
  fxRate: number | null;
  fee: number | null;
  feeBase: number | null;
  tax: number | null;
  taxBase: number | null;
};

const TRANSFER_TYPES: ReadonlySet<string> = new Set([
  "transfer_in",
  "transfer_out",
  "opening_balance",
]);

/** Fee or tax in EUR (the only book this runs on), never below 0. */
function costInBase(
  row: BenchmarkLogbookRow,
  base: number | null,
  native: number | null,
): number {
  const value = bookedAmountInBase({
    base,
    native,
    currency: row.currency,
    fxRate: row.fxRate,
    baseCurrency: BENCHMARK_CURRENCY,
  });
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}

/** Money out as a negative flow; nothing left after costs is 0, not −0. */
function outflow(value: number): number {
  return value > 0 ? -value : 0;
}

/**
 * Money the booking moved into (+) or out of (−) Finanzwerte. A buy costs
 * amount + fee; a sale and a dividend pay out after fee and tax. Cash and
 * credit-card rows are not Finanzwerte. A transfer without a value comes back
 * as `"unvalued"`, so the page can say it was not mirrored.
 */
export function benchmarkFlowFromLogbook(
  row: BenchmarkLogbookRow,
): BenchmarkFlow | "unvalued" | null {
  if (row.accountType === "credit_card" || isLogbookCashSymbol(row.symbol)) {
    return null;
  }
  const date = ymd(row.transactionDate);
  if (!date) return null;
  const gross = Number.isFinite(row.amountEur) ? Math.abs(row.amountEur) : 0;
  if (TRANSFER_TYPES.has(row.transactionType) && gross === 0) {
    return "unvalued";
  }
  const fee = costInBase(row, row.feeBase, row.fee);
  const tax = costInBase(row, row.taxBase, row.tax);
  switch (row.transactionType) {
    case "buy":
      return { date, amount: gross + fee };
    case "transfer_in":
    case "opening_balance":
      return { date, amount: gross };
    case "sell":
      return { date, amount: outflow(gross - fee - tax) };
    case "transfer_out":
      return { date, amount: outflow(gross) };
    case "dividend":
      return { date, amount: outflow(gross - tax) };
    default:
      return null;
  }
}

/** A move between your own accounts lands within this many days. */
const INTERNAL_MOVE_MAX_DAYS = 31;
/** Network or broker fees may shave the count on the way (Bitcoin BTC). */
const INTERNAL_MOVE_MIN_SHARE = 0.98;
/** Rounding on the receiving side may add a hair (one satoshi, a fraction). */
const INTERNAL_MOVE_MAX_SHARE = 1.0001;
const QTY_EPSILON = 1e-9;

type TransferLeg = {
  row: number;
  symbol: string;
  day: number;
  quantity: number;
};

function transferLeg(
  row: BenchmarkLogbookRow,
  index: number,
): TransferLeg | null {
  const date = ymd(row.transactionDate);
  const quantity = row.quantity == null ? 0 : Math.abs(row.quantity);
  if (!date || !(quantity > QTY_EPSILON)) return null;
  return {
    row: index,
    symbol: row.symbol.trim().toUpperCase(),
    day: Date.parse(`${date}T00:00:00Z`) / 86_400_000,
    quantity,
  };
}

/**
 * Rows that are moves between your own accounts: a transfer out and a
 * transfer in of the same symbol, within a month of each other (either order),
 * the in leg holding 98–100.01 % of the count that went out. Closest pairs win
 * and each leg pairs once. Nothing left Finanzwerte, so neither leg is money
 * in or out.
 */
export function findInternalMoves(
  rows: readonly BenchmarkLogbookRow[],
): Set<number> {
  const outs: TransferLeg[] = [];
  const ins: TransferLeg[] = [];
  rows.forEach((row, index) => {
    if (
      row.transactionType !== "transfer_out" &&
      row.transactionType !== "transfer_in"
    ) {
      return;
    }
    const leg = transferLeg(row, index);
    if (!leg) return;
    (row.transactionType === "transfer_out" ? outs : ins).push(leg);
  });
  // Closest pairs first, so a later out leg keeps the in leg next to it.
  const candidates: { out: number; in: number; gap: number }[] = [];
  for (const out of outs) {
    for (const leg of ins) {
      if (leg.symbol !== out.symbol) continue;
      const gap = Math.abs(leg.day - out.day);
      const share = leg.quantity / out.quantity;
      if (
        gap <= INTERNAL_MOVE_MAX_DAYS &&
        share >= INTERNAL_MOVE_MIN_SHARE &&
        share <= INTERNAL_MOVE_MAX_SHARE
      ) {
        candidates.push({ out: out.row, in: leg.row, gap });
      }
    }
  }
  candidates.sort((a, b) => a.gap - b.gap || a.out - b.out || a.in - b.in);

  const internal = new Set<number>();
  for (const pair of candidates) {
    if (internal.has(pair.out) || internal.has(pair.in)) continue;
    internal.add(pair.out);
    internal.add(pair.in);
  }
  return internal;
}

/**
 * Net flows per day, plus the dates of transfers that carry no value. Moves
 * between your own accounts are left out (see `findInternalMoves`).
 */
export function buildBenchmarkFlows(rows: readonly BenchmarkLogbookRow[]): {
  flows: BenchmarkFlow[];
  unvaluedDates: string[];
} {
  const internal = findInternalMoves(rows);
  const flows: BenchmarkFlow[] = [];
  const unvaluedDates: string[] = [];
  rows.forEach((row, index) => {
    if (internal.has(index)) return;
    const flow = benchmarkFlowFromLogbook(row);
    if (flow === "unvalued") {
      unvaluedDates.push(row.transactionDate.slice(0, YMD_LENGTH));
    } else if (flow) {
      flows.push(flow);
    }
  });
  return {
    flows: normalizeBenchmarkFlows(flows),
    unvaluedDates: unvaluedDates.sort(),
  };
}
