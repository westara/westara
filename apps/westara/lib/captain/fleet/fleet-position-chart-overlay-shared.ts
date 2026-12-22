/** Client-safe position-sheet price overlay — marks, splits, Einstand, Y domain. */

import {
  type CostBasisMethod,
  POSITION_QTY_EPSILON,
  walkAvgCostAfterEvents,
} from "@/lib/captain/fleet/holdings-from-logbook-shared";
import { normalizeLedgerEventDate } from "@/lib/captain/ledger/stock-split-shared";
import type { LedgerPositionEvent } from "@/lib/captain/ledger/types";

/** Recent-event list on the sheet stays short. */
export const POSITION_SHEET_RECENT_EVENT_LIMIT = 8;

/** Overlay-type logbook rows for the holding-life chart (not the recent list). */
export const POSITION_SHEET_CHART_EVENT_FETCH = 500;

/** Stored daily bars to read for 90d + holding range + 200-day SMA lookback. */
export const POSITION_SHEET_PRICE_HISTORY_FETCH = 504;

/** Background extend cap (~2y trading days). Not used on sheet-open GET. */
export const POSITION_HISTORY_EXTEND_DAYS = POSITION_SHEET_PRICE_HISTORY_FETCH;

export const POSITION_CHART_RANGE_90D = "90d";
export const POSITION_CHART_RANGE_HOLDING = "holding";
export type PositionChartRange =
  | typeof POSITION_CHART_RANGE_90D
  | typeof POSITION_CHART_RANGE_HOLDING;

export const POSITION_CHART_SMA_PERIOD = 200;

/** Hide trade beads when the window is denser than this (Sparplan / import). */
export const POSITION_CHART_MARK_MAX = 8;

const MS_PER_DAY = 86_400_000;
export const POSITION_CHART_WEEKEND_SNAP_DAYS = 3;

export const POSITION_CHART_TRADE_TYPES = [
  "buy",
  "sell",
  "transfer_in",
  "transfer_out",
] as const;

export type PositionChartTradeType =
  (typeof POSITION_CHART_TRADE_TYPES)[number];

export type PositionChartMarkKind = "buy" | "sell" | "mixed";

export type PositionChartOverlayEventInput = {
  id: string;
  transactionDate: string;
  transactionType: string;
  quantity: string | number;
  price?: string | number | null;
  amountEur?: string | number | null;
  notes?: string | null;
};

export type PositionChartOverlayEvent = {
  id: string;
  transactionDate: string;
  transactionType: string;
  quantity: number;
  price: number | null;
};

export type PositionChartPoint = {
  date: string;
  close: number;
  sma200?: number | null;
  /** Stepped Einstand as of this session, when the walk is trusted. */
  avgCost?: number | null;
  markKind?: PositionChartMarkKind;
  markEvents?: PositionChartOverlayEvent[];
  splitEvents?: PositionChartOverlayEvent[];
};

export type PositionChartOverlay = {
  points: PositionChartPoint[];
  showMarks: boolean;
  markEventCount: number;
  splitDates: string[];
  avgCostLine: number | null;
  hasWalkingAvgCost: boolean;
  hasSma200: boolean;
  yDomain: [number, number] | null;
  dateByEventId: Record<string, string>;
};

export function isPositionChartTradeType(
  type: string,
): type is PositionChartTradeType {
  return (POSITION_CHART_TRADE_TYPES as readonly string[]).includes(type);
}

export function isPositionChartSplitType(type: string): boolean {
  return type === "stock_split";
}

export const POSITION_CHART_EVENT_TYPES = [
  ...POSITION_CHART_TRADE_TYPES,
  "stock_split",
  "opening_balance",
] as const;

/** Dates that start the holding-life window (not all become beads). */
export function isPositionChartRangeStartType(type: string): boolean {
  return (
    isPositionChartTradeType(type) ||
    isPositionChartSplitType(type) ||
    type === "opening_balance"
  );
}

export function isPositionChartInboundType(type: string): boolean {
  return type === "buy" || type === "transfer_in";
}

export function isPositionChartOutboundType(type: string): boolean {
  return type === "sell" || type === "transfer_out";
}

function finiteNumber(
  value: string | number | null | undefined,
): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== "string") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toOverlayEvent(
  input: PositionChartOverlayEventInput,
): PositionChartOverlayEvent | null {
  const quantity = finiteNumber(input.quantity);
  if (quantity == null) return null;
  return {
    id: input.id,
    transactionDate: String(input.transactionDate),
    transactionType: input.transactionType,
    quantity,
    price: finiteNumber(input.price ?? null),
  };
}

function markKindFromEvents(
  events: readonly PositionChartOverlayEvent[],
): PositionChartMarkKind {
  const hasIn = events.some((event) =>
    isPositionChartInboundType(event.transactionType),
  );
  const hasOut = events.some((event) =>
    isPositionChartOutboundType(event.transactionType),
  );
  if (hasIn && hasOut) return "mixed";
  if (hasOut) return "sell";
  return "buy";
}

/**
 * Draw Einstand when it sits on the path, or just outside if the 90-day
 * move would still occupy at least 40% of the plot.
 */
export function shouldShowPriceChartAvgCost(
  avgCost: number,
  closes: readonly number[],
): boolean {
  if (!Number.isFinite(avgCost) || !closes.length) return false;
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  if (avgCost >= min && avgCost <= max) return true;
  const span = max - min || Math.abs(max) * 0.1 || 1;
  const padded = Math.max(max, avgCost) - Math.min(min, avgCost) || span;
  return span / padded >= 0.4;
}

export function priceChartYDomain(
  closes: readonly number[],
  extras: readonly (number | null | undefined)[] = [],
): [number, number] | null {
  const values = closes.filter((close) => Number.isFinite(close));
  if (!values.length) return null;

  let min = Math.min(...values);
  let max = Math.max(...values);

  for (const extra of extras) {
    if (extra == null || !Number.isFinite(extra)) continue;
    min = Math.min(min, extra);
    max = Math.max(max, extra);
  }

  const range = max - min || Math.abs(max) * 0.1 || 1;
  const pad = Math.max(range * 0.12, 0.05);
  return [Math.max(0, min - pad), max + pad];
}

function dayMs(date: string): number | null {
  const parsed = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Map a logbook day onto a trading-day bar. Weekends snap to the next session
 * (or the previous last bar if the event is just after the window).
 */
export function snapEventDateToChart(
  eventDate: string,
  chartDates: readonly string[],
): string | null {
  const day = normalizeLedgerEventDate(eventDate);
  if (!day || !chartDates.length) return null;

  const normalizedToOriginal = new Map<string, string>();
  for (const raw of chartDates) {
    const normalized = normalizeLedgerEventDate(String(raw));
    if (normalized && !normalizedToOriginal.has(normalized)) {
      normalizedToOriginal.set(normalized, String(raw));
    }
  }

  const sorted = [...normalizedToOriginal.keys()].sort();
  if (!sorted.length) return null;

  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last) return null;

  const exact = normalizedToOriginal.get(day);
  if (exact) return exact;

  if (day < first) return null;

  if (day > last) {
    const lastMs = dayMs(last);
    const eventMs = dayMs(day);
    if (
      lastMs != null &&
      eventMs != null &&
      eventMs - lastMs <= POSITION_CHART_WEEKEND_SNAP_DAYS * MS_PER_DAY
    ) {
      return normalizedToOriginal.get(last) ?? null;
    }
    return null;
  }

  for (const candidate of sorted) {
    if (candidate >= day) {
      return normalizedToOriginal.get(candidate) ?? null;
    }
  }
  return normalizedToOriginal.get(last) ?? null;
}

export function chartDateForEventId(
  overlay: Pick<PositionChartOverlay, "dateByEventId">,
  eventId: string,
): string | null {
  return overlay.dateByEventId[eventId] ?? null;
}

export function overlayEventIdsOnDate(
  point: Pick<PositionChartPoint, "markEvents" | "splitEvents"> | undefined,
): string[] {
  if (!point) return [];
  const ids: string[] = [];
  for (const event of point.markEvents ?? []) ids.push(event.id);
  for (const event of point.splitEvents ?? []) ids.push(event.id);
  return ids;
}

export function pointHasOverlay(
  point: Pick<PositionChartPoint, "markEvents" | "splitEvents"> | undefined,
): boolean {
  return overlayEventIdsOnDate(point).length > 0;
}

export function firstChartEventDate(
  transactions: readonly Pick<
    PositionChartOverlayEventInput,
    "transactionDate" | "transactionType"
  >[],
): string | null {
  let first: string | null = null;
  for (const row of transactions) {
    if (!isPositionChartRangeStartType(row.transactionType)) continue;
    const day = normalizeLedgerEventDate(String(row.transactionDate));
    if (!day) continue;
    if (!first || day < first) first = day;
  }
  return first;
}

export function shiftIsoDate(iso: string, days: number): string | null {
  const day = normalizeLedgerEventDate(iso);
  if (!day) return null;
  const ms = dayMs(day);
  if (ms == null) return null;
  return new Date(ms + days * MS_PER_DAY).toISOString().slice(0, 10);
}

export type CurrentHoldingOpen = {
  date: string;
  startType: string;
};

/**
 * Start of the *current* open lot — first inbound after quantity last hit zero.
 * Falls back to the earliest range-start date when events cannot be replayed.
 */
export function currentHoldingOpen(
  transactions: readonly PositionChartOverlayEventInput[],
): CurrentHoldingOpen | null {
  const ledgerEvents = transactions
    .map(overlayEventToLedger)
    .filter((event): event is LedgerPositionEvent => event != null);
  if (ledgerEvents.length > 0) {
    const steps = walkAvgCostAfterEvents(ledgerEvents);
    let open: CurrentHoldingOpen | null = null;
    let prevQty = 0;
    for (const step of steps) {
      const qty = step.quantity;
      const wasFlat = prevQty <= POSITION_QTY_EPSILON;
      const isOpen = qty > POSITION_QTY_EPSILON;
      if (isOpen && wasFlat) {
        const date = normalizeLedgerEventDate(String(step.transactionDate));
        if (date) {
          open = { date, startType: step.transactionType };
        }
      } else if (!isOpen) {
        open = null;
      }
      prevQty = qty;
    }
    if (open) return open;
  }

  const date = firstChartEventDate(transactions);
  if (!date) return null;
  const start = transactions.find(
    (row) =>
      isPositionChartRangeStartType(row.transactionType) &&
      normalizeLedgerEventDate(String(row.transactionDate)) === date,
  );
  return { date, startType: start?.transactionType ?? "buy" };
}

export function sortPriceHistoryAscending<T extends { date: string }>(
  history: readonly T[],
): T[] {
  return [...history].sort((left, right) =>
    String(left.date).localeCompare(String(right.date)),
  );
}

export function slicePriceHistoryForRange<T extends { date: string }>(
  history: readonly T[],
  range: PositionChartRange,
  firstEventDate: string | null,
): T[] {
  const sorted = sortPriceHistoryAscending(history);
  if (range === POSITION_CHART_RANGE_90D) {
    return sorted.slice(-90);
  }
  if (!firstEventDate) return sorted;
  const start = normalizeLedgerEventDate(firstEventDate);
  const fromEvent = sorted.filter(
    (point) => normalizeLedgerEventDate(String(point.date)) >= start,
  );
  return fromEvent.length ? fromEvent : sorted;
}

export function shouldExtendPositionHistory(input: {
  storedDays: number;
  tapeStartsAfterFirstEvent: boolean;
}): boolean {
  if (input.storedDays >= POSITION_HISTORY_EXTEND_DAYS) return false;
  if (input.tapeStartsAfterFirstEvent) return true;
  return input.storedDays < POSITION_CHART_SMA_PERIOD;
}

export function tapeStartsAfterFirstEvent(
  visibleHistory: readonly { date: string }[],
  firstEventDate: string | null,
): boolean {
  if (!firstEventDate || !visibleHistory.length) return false;
  const firstBar = normalizeLedgerEventDate(String(visibleHistory[0]?.date));
  const firstEvent = normalizeLedgerEventDate(firstEventDate);
  return Boolean(firstBar && firstEvent && firstBar > firstEvent);
}

/** Simple moving average; `null` until `period` finite closes exist. */
export function computeSimpleMovingAverage(
  values: readonly number[],
  period: number,
): Array<number | null> {
  const out: Array<number | null> = Array.from(
    { length: values.length },
    () => null,
  );
  if (period < 1 || values.length < period) return out;

  let sum = 0;
  for (let index = 0; index < values.length; index++) {
    const value = values[index];
    if (!Number.isFinite(value)) {
      return out.map(() => null);
    }
    sum += value;
    if (index >= period) {
      sum -= values[index - period] ?? 0;
    }
    if (index >= period - 1) {
      out[index] = sum / period;
    }
  }
  return out;
}

export function smaByDate(
  history: readonly { date: string; close: number }[],
  period: number,
): Map<string, number> {
  const sorted = sortPriceHistoryAscending(history);
  const series = computeSimpleMovingAverage(
    sorted.map((point) => point.close),
    period,
  );
  const byDate = new Map<string, number>();
  for (let index = 0; index < sorted.length; index++) {
    const value = series[index];
    const point = sorted[index];
    if (value != null && point) byDate.set(String(point.date), value);
  }
  return byDate;
}

/** Relative slack vs today's Ø Kosten before we trust a reconstructed walk. */
export const AVG_COST_WALK_MATCH_RATIO = 0.02;

function overlayEventToLedger(
  input: PositionChartOverlayEventInput,
): LedgerPositionEvent | null {
  const quantity = finiteNumber(input.quantity);
  if (quantity == null) return null;
  return {
    id: input.id,
    transactionType: input.transactionType,
    quantity,
    price: finiteNumber(input.price ?? null),
    amountEur: finiteNumber(input.amountEur ?? null) ?? 0,
    transactionDate: String(input.transactionDate),
    notes: input.notes ?? null,
  };
}

export function walkingAvgCostMatchesCurrent(
  walked: number | null,
  current: number | null,
): boolean {
  if (walked == null || current == null)
    return walked == null && current == null;
  if (!Number.isFinite(walked) || !Number.isFinite(current)) return false;
  const denom = Math.max(Math.abs(current), 1);
  return Math.abs(walked - current) / denom <= AVG_COST_WALK_MATCH_RATIO;
}

export function countDistinctAvgCostLevels(
  values: readonly (number | null | undefined)[],
): number {
  let count = 0;
  let prev = Number.NaN;
  const sorted = values
    .filter((value): value is number => value != null && Number.isFinite(value))
    .sort((left, right) => left - right);
  for (const value of sorted) {
    if (
      !Number.isFinite(prev) ||
      Math.abs(value - prev) / Math.max(Math.abs(prev), 1) > 0.001
    ) {
      count += 1;
      prev = value;
    }
  }
  return count;
}

export function stampWalkingAvgCost(
  points: PositionChartPoint[],
  transactions: readonly PositionChartOverlayEventInput[],
  method?: CostBasisMethod | string | null,
): number | null {
  const ledgerEvents = transactions
    .map(overlayEventToLedger)
    .filter((event): event is LedgerPositionEvent => event != null);
  if (!ledgerEvents.length || !points.length) return null;

  const chartDates = points.map((point) => point.date);
  const firstBar = normalizeLedgerEventDate(chartDates[0] ?? "");
  const steps = walkAvgCostAfterEvents(ledgerEvents, method);
  const byDate = new Map<string, number | null>();
  let carry: number | null = null;

  for (const step of steps) {
    const day = normalizeLedgerEventDate(String(step.transactionDate));
    if (firstBar && day && day < firstBar) {
      carry = step.avgCost;
      continue;
    }
    const snapped = snapEventDateToChart(step.transactionDate, chartDates);
    if (!snapped) continue;
    byDate.set(snapped, step.avgCost);
  }

  for (const point of points) {
    if (byDate.has(point.date)) {
      carry = byDate.get(point.date) ?? null;
    }
    if (carry != null) point.avgCost = carry;
  }

  return lastFiniteAvgCost(points);
}

export function lastFiniteAvgCost(
  points: readonly Pick<PositionChartPoint, "avgCost">[],
): number | null {
  for (let index = points.length - 1; index >= 0; index -= 1) {
    const value = points[index]?.avgCost;
    if (value != null && Number.isFinite(value)) return value;
  }
  return null;
}

export function buildPositionChartOverlay(input: {
  priceHistory: readonly { date: string; close: number }[];
  transactions: readonly PositionChartOverlayEventInput[];
  avgCost?: number | null;
  /** Lookback tape for SMA (usually the unsliced stored history). */
  smaLookbackHistory?: readonly { date: string; close: number }[];
  smaPeriod?: number | null;
  costBasisMethod?: CostBasisMethod | string | null;
}): PositionChartOverlay {
  const points: PositionChartPoint[] = input.priceHistory.map((point) => ({
    date: String(point.date),
    close: point.close,
  }));
  const chartDates = points.map((point) => point.date);
  const pointByDate = new Map(points.map((point) => [point.date, point]));
  const dateByEventId: Record<string, string> = {};

  const tradesByDate = new Map<string, PositionChartOverlayEvent[]>();
  const splitsByDate = new Map<string, PositionChartOverlayEvent[]>();

  for (const raw of input.transactions) {
    const isTrade = isPositionChartTradeType(raw.transactionType);
    const isSplit = isPositionChartSplitType(raw.transactionType);
    if (!isTrade && !isSplit) continue;

    const snapped = snapEventDateToChart(raw.transactionDate, chartDates);
    if (!snapped) continue;

    const event = toOverlayEvent(raw);
    if (!event) continue;

    dateByEventId[event.id] = snapped;
    const bucket = isSplit ? splitsByDate : tradesByDate;
    const existing = bucket.get(snapped);
    if (existing) existing.push(event);
    else bucket.set(snapped, [event]);
  }

  const markEventCount = [...tradesByDate.values()].reduce(
    (sum, events) => sum + events.length,
    0,
  );
  const showMarks =
    markEventCount > 0 && markEventCount <= POSITION_CHART_MARK_MAX;

  if (showMarks) {
    for (const [date, events] of tradesByDate) {
      const point = pointByDate.get(date);
      if (!point) continue;
      point.markKind = markKindFromEvents(events);
      point.markEvents = events;
    }
  }

  const splitDates: string[] = [];
  for (const [date, events] of splitsByDate) {
    const point = pointByDate.get(date);
    if (!point) continue;
    point.splitEvents = events;
    splitDates.push(date);
  }
  splitDates.sort();

  const closes = points
    .map((point) => point.close)
    .filter((close) => Number.isFinite(close));
  const currentAvgCost =
    input.avgCost != null && Number.isFinite(input.avgCost)
      ? input.avgCost
      : null;
  const walkedAvgCost = stampWalkingAvgCost(
    points,
    input.transactions,
    input.costBasisMethod,
  );
  const walkTrusted =
    currentAvgCost == null
      ? walkedAvgCost != null
      : walkingAvgCostMatchesCurrent(walkedAvgCost, currentAvgCost);
  if (!walkTrusted) {
    for (const point of points) {
      point.avgCost = undefined;
    }
  }
  const avgCost = walkTrusted
    ? (walkedAvgCost ?? currentAvgCost)
    : currentAvgCost;
  const walkingLevels = walkTrusted
    ? points.map((point) => point.avgCost ?? null)
    : [];
  const showableWalking = walkingLevels.filter(
    (level): level is number =>
      level != null && shouldShowPriceChartAvgCost(level, closes),
  );
  const hasWalkingAvgCost =
    walkTrusted && countDistinctAvgCostLevels(showableWalking) >= 2;
  const avgCostLine =
    avgCost != null && shouldShowPriceChartAvgCost(avgCost, closes)
      ? avgCost
      : null;

  const smaPeriod =
    input.smaPeriod != null && input.smaPeriod > 0 ? input.smaPeriod : null;
  const lookback = input.smaLookbackHistory ?? input.priceHistory;
  const canSma = smaPeriod != null && lookback.length >= smaPeriod;
  const smaMap = canSma ? smaByDate(lookback, smaPeriod) : null;
  let hasSma200 = false;
  if (smaMap) {
    for (const point of points) {
      const sma = smaMap.get(point.date);
      if (sma != null) {
        point.sma200 = sma;
        hasSma200 = true;
      }
    }
  }

  const smaValues = hasSma200
    ? points.map((point) => point.sma200 ?? null)
    : [];

  return {
    points,
    showMarks,
    markEventCount,
    splitDates,
    avgCostLine,
    hasSma200,
    hasWalkingAvgCost,
    yDomain: priceChartYDomain(closes, [
      avgCostLine,
      ...showableWalking,
      ...smaValues,
    ]),
    dateByEventId,
  };
}
