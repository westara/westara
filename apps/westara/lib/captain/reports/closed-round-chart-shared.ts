/** Client-safe closed-round chart window — stored tape or fill path, no vendors. */

import {
  isPositionChartRangeStartType,
  POSITION_CHART_WEEKEND_SNAP_DAYS,
  type PositionChartOverlayEventInput,
  sortPriceHistoryAscending,
} from "@/lib/captain/fleet/fleet-position-chart-overlay-shared";
import { normalizeLedgerEventDate } from "@/lib/captain/ledger/stock-split-shared";

export type ClosedRoundChartEvent = PositionChartOverlayEventInput;

/** First ISO trade/quote code on the round tape — not portfolio base. */
export function pickClosedRoundQuoteCurrency(
  events: readonly { currency?: string | null }[],
): string | null {
  for (const event of events) {
    const code = event.currency?.trim().toUpperCase() ?? "";
    if (/^[A-Z]{3}$/.test(code) && code !== "BTC") return code;
  }
  return null;
}

function finitePrice(value: string | number | null | undefined): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value !== "string") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function slicePriceHistoryBetween<T extends { date: string }>(
  history: readonly T[],
  startDate: string,
  endDate: string,
): T[] {
  const start = normalizeLedgerEventDate(startDate);
  const end = normalizeLedgerEventDate(endDate);
  if (!start || !end) return [];
  return sortPriceHistoryAscending(history).filter((point) => {
    const day = normalizeLedgerEventDate(String(point.date));
    return Boolean(day && day >= start && day <= end);
  });
}

export function filterEventsToRound(
  events: readonly ClosedRoundChartEvent[],
  startDate: string,
  endDate: string,
): ClosedRoundChartEvent[] {
  const start = normalizeLedgerEventDate(startDate);
  const end = normalizeLedgerEventDate(endDate);
  if (!start || !end) return [];
  return events.filter((event) => {
    if (!isPositionChartRangeStartType(event.transactionType)) return false;
    const day = normalizeLedgerEventDate(String(event.transactionDate));
    return Boolean(day && day >= start && day <= end);
  });
}

const MS_PER_DAY = 86_400_000;

function dayMs(date: string): number | null {
  const parsed = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(parsed) ? parsed : null;
}

function barCoversTarget(
  barDate: string,
  targetDate: string,
  side: "start" | "end",
): boolean {
  const bar = normalizeLedgerEventDate(barDate);
  const target = normalizeLedgerEventDate(targetDate);
  if (!bar || !target) return false;
  if (side === "start" && bar <= target) return true;
  if (side === "end" && bar >= target) return true;
  const barMs = dayMs(bar);
  const targetMs = dayMs(target);
  if (barMs == null || targetMs == null) return false;
  return (
    Math.abs(barMs - targetMs) <= POSITION_CHART_WEEKEND_SNAP_DAYS * MS_PER_DAY
  );
}

/** True when the first/last stored bars span the round, allowing a weekend snap. */
export function marketTapeCoversRound(
  market: readonly { date: string }[],
  openDate: string,
  closeDate: string,
): boolean {
  if (!market.length) return false;
  const first = market[0]?.date;
  const last = market[market.length - 1]?.date;
  if (!first || !last) return false;
  return (
    barCoversTarget(first, openDate, "start") &&
    barCoversTarget(last, closeDate, "end")
  );
}

/** One close per day from fills — used when no stored market tape covers the round. */
export function buildFillPathFromEvents(
  events: readonly ClosedRoundChartEvent[],
): { date: string; close: number }[] {
  const byDate = new Map<string, number>();
  for (const event of events) {
    const day = normalizeLedgerEventDate(String(event.transactionDate));
    const price = finitePrice(event.price ?? null);
    if (!day || price == null) continue;
    byDate.set(day, price);
  }
  return [...byDate.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([date, close]) => ({ date, close }));
}

export function resolveClosedRoundChartSeries(input: {
  priceHistory: readonly { date: string; close: number }[];
  events: readonly ClosedRoundChartEvent[];
  openDate: string;
  closeDate: string;
}): {
  visibleHistory: { date: string; close: number }[];
  roundEvents: ClosedRoundChartEvent[];
  usedFillPath: boolean;
} {
  const roundEvents = filterEventsToRound(
    input.events,
    input.openDate,
    input.closeDate,
  );
  const market = slicePriceHistoryBetween(
    input.priceHistory,
    input.openDate,
    input.closeDate,
  );
  if (marketTapeCoversRound(market, input.openDate, input.closeDate)) {
    return {
      visibleHistory: market,
      roundEvents,
      usedFillPath: false,
    };
  }
  const fills = buildFillPathFromEvents(roundEvents);
  if (fills.length > 0) {
    return {
      visibleHistory: fills,
      roundEvents,
      usedFillPath: true,
    };
  }
  return {
    visibleHistory: market,
    roundEvents,
    usedFillPath: false,
  };
}
