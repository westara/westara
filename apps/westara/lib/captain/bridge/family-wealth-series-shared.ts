import { meanBridgeNetWorthValues } from "@/lib/captain/bridge/family-wealth-overview-shared";
import {
  formatDateDayMonth,
  formatMoney,
  formatSignedMoney,
} from "@/lib/captain/core/formatters";

/** ViewBox for the Bridge wealth series (not the 22px spark).
 * Horizontal pad stays 0 so the plot shares left/right edges with
 * the date · amount callouts and the gold total above.
 */
export const BRIDGE_NET_WORTH_SERIES_VIEW_W = 320;
export const BRIDGE_NET_WORTH_SERIES_VIEW_H = 100;
export const BRIDGE_NET_WORTH_SERIES_PAD = {
  left: 0,
  right: 0,
  // Room for the high and low prices above and below the line.
  top: 16,
  bottom: 16,
} as const;

export type BridgeNetWorthSeriesPoint = {
  x: number;
  y: number;
  value: number;
  index: number;
};

/**
 * Minimum positive AUM points before the strip claims a full “30 days” window.
 * Below this, label honesty is “Since start” (snapshots still building).
 */
export const BRIDGE_NET_WORTH_TREND_FULL_SERIES_MIN = 20;

function seriesMidY(
  height: number,
  pad: typeof BRIDGE_NET_WORTH_SERIES_PAD,
): number {
  const plotH = height - pad.top - pad.bottom;
  return pad.top + plotH / 2;
}

function seriesY(
  value: number,
  min: number,
  range: number,
  height: number,
  pad: typeof BRIDGE_NET_WORTH_SERIES_PAD,
  flat: boolean,
): number {
  if (flat) return seriesMidY(height, pad);
  const plotH = height - pad.top - pad.bottom;
  return pad.top + plotH - ((value - min) / range) * plotH;
}

/** Padded series points for the Bridge wealth card (smooth line + mean). */
export function buildBridgeNetWorthSeriesPoints(
  values: readonly number[],
  width = BRIDGE_NET_WORTH_SERIES_VIEW_W,
  height = BRIDGE_NET_WORTH_SERIES_VIEW_H,
  pad: typeof BRIDGE_NET_WORTH_SERIES_PAD = BRIDGE_NET_WORTH_SERIES_PAD,
): BridgeNetWorthSeriesPoint[] | null {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const flat = min === max;
  const range = flat ? 1 : max - min;
  const lastIndex = values.length - 1;
  const plotW = width - pad.left - pad.right;

  return values.map((value, index) => ({
    x: pad.left + (index / lastIndex) * plotW,
    y: seriesY(value, min, range, height, pad, flat),
    value,
    index,
  }));
}

export function buildBridgeNetWorthSeriesPolyline(
  points: readonly BridgeNetWorthSeriesPoint[],
): string {
  return points.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");
}

function clampSeriesY(
  y: number,
  height: number,
  pad: typeof BRIDGE_NET_WORTH_SERIES_PAD,
): number {
  const minY = pad.top;
  const maxY = height - pad.bottom;
  return Math.min(maxY, Math.max(minY, y));
}

type SeriesCubic = {
  c1x: number;
  c1y: number;
  c2x: number;
  c2y: number;
  x: number;
  y: number;
};

/** One Catmull-Rom segment. Control Y stays inside the plot band. */
function seriesSegmentCubic(
  points: readonly BridgeNetWorthSeriesPoint[],
  index: number,
  height: number,
  pad: typeof BRIDGE_NET_WORTH_SERIES_PAD,
): SeriesCubic | null {
  const p0 = points[index - 1] ?? points[index];
  const p1 = points[index];
  const p2 = points[index + 1];
  const p3 = points[index + 2] ?? p2;
  if (!p0 || !p1 || !p2 || !p3) return null;
  return {
    c1x: p1.x + (p2.x - p0.x) / 6,
    c1y: clampSeriesY(p1.y + (p2.y - p0.y) / 6, height, pad),
    c2x: p2.x - (p3.x - p1.x) / 6,
    c2y: clampSeriesY(p2.y - (p3.y - p1.y) / 6, height, pad),
    x: p2.x,
    y: p2.y,
  };
}

function formatSeriesCubic(cubic: SeriesCubic): string {
  return `C ${cubic.c1x.toFixed(2)},${cubic.c1y.toFixed(2)} ${cubic.c2x.toFixed(2)},${cubic.c2y.toFixed(2)} ${cubic.x.toFixed(2)},${cubic.y.toFixed(2)}`;
}

function seriesSmoothLinePath(
  points: readonly BridgeNetWorthSeriesPoint[],
  height: number,
  pad: typeof BRIDGE_NET_WORTH_SERIES_PAD,
): string | null {
  if (points.length < 2) return null;
  const first = points[0];
  if (!first) return null;
  const parts: string[] = [`M ${first.x.toFixed(2)},${first.y.toFixed(2)}`];
  for (let i = 0; i < points.length - 1; i++) {
    const cubic = seriesSegmentCubic(points, i, height, pad);
    if (!cubic) continue;
    parts.push(formatSeriesCubic(cubic));
  }
  if (parts.length < 2) return null;
  return parts.join(" ");
}

/**
 * Room for the end disc. Only the last sample's x moves left; its y stays
 * the latest value so the disc is the actual Vermögen, not a point along
 * the curve.
 */
function pointsWithEndInset(
  points: readonly BridgeNetWorthSeriesPoint[],
  insetView: number,
): BridgeNetWorthSeriesPoint[] {
  if (!(insetView > 0) || points.length < 2) return points.slice();
  const last = points.at(-1);
  const prev = points.at(-2);
  if (!last || !prev) return points.slice();
  const span = last.x - prev.x;
  const inset = Math.min(insetView, Math.max(0, span - 0.75));
  if (inset <= 0) return points.slice();
  const next = points.slice();
  next[next.length - 1] = { ...last, x: last.x - inset };
  return next;
}

/**
 * Catmull-Rom → cubic Bézier so the series rounds through each point
 * instead of drawing a polyline. Control Y is clamped to the plot band
 * so spikes do not overshoot the card.
 */
export function buildBridgeNetWorthSeriesSmoothLinePath(
  points: readonly BridgeNetWorthSeriesPoint[],
  height = BRIDGE_NET_WORTH_SERIES_VIEW_H,
  pad: typeof BRIDGE_NET_WORTH_SERIES_PAD = BRIDGE_NET_WORTH_SERIES_PAD,
): string | null {
  return seriesSmoothLinePath(points, height, pad);
}

/**
 * Gold stroke ending on the latest value, `insetView` units inside the
 * right edge. The area continues flat at that same value to the edge.
 */
export function buildBridgeNetWorthSeriesStrokeEnd(
  points: readonly BridgeNetWorthSeriesPoint[],
  insetView = 0,
  height = BRIDGE_NET_WORTH_SERIES_VIEW_H,
  pad: typeof BRIDGE_NET_WORTH_SERIES_PAD = BRIDGE_NET_WORTH_SERIES_PAD,
): { d: string; x: number; y: number } | null {
  const drawn = pointsWithEndInset(points, insetView);
  const d = seriesSmoothLinePath(drawn, height, pad);
  const end = drawn.at(-1);
  if (!d || !end) return null;
  return { d, x: end.x, y: end.y };
}

export function buildBridgeNetWorthSeriesAreaPath(
  points: readonly BridgeNetWorthSeriesPoint[],
  height = BRIDGE_NET_WORTH_SERIES_VIEW_H,
  pad: typeof BRIDGE_NET_WORTH_SERIES_PAD = BRIDGE_NET_WORTH_SERIES_PAD,
  insetView = 0,
): string | null {
  if (points.length < 2) return null;
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;
  const drawn = pointsWithEndInset(points, insetView);
  const end = drawn.at(-1);
  const line = seriesSmoothLinePath(drawn, height, pad);
  if (!line || !end) return null;
  const floor = height - pad.bottom;
  const ledge =
    end.x < last.x ? ` L ${last.x.toFixed(2)},${end.y.toFixed(2)}` : "";
  return `${line}${ledge} L ${last.x.toFixed(2)},${floor.toFixed(2)} L ${first.x.toFixed(2)},${floor.toFixed(2)} Z`;
}

export function bridgeNetWorthMeanY(
  values: readonly number[],
  height = BRIDGE_NET_WORTH_SERIES_VIEW_H,
  pad: typeof BRIDGE_NET_WORTH_SERIES_PAD = BRIDGE_NET_WORTH_SERIES_PAD,
): number | null {
  const mean = meanBridgeNetWorthValues(values);
  if (mean == null) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const flat = min === max;
  const range = flat ? 1 : max - min;
  return seriesY(mean, min, range, height, pad, flat);
}

export function nearestBridgeNetWorthSeriesIndex(
  points: readonly BridgeNetWorthSeriesPoint[],
  viewX: number,
): number {
  if (points.length === 0) return 0;
  let best = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < points.length; i++) {
    const dist = Math.abs((points[i]?.x ?? 0) - viewX);
    if (dist < bestDist) {
      bestDist = dist;
      best = i;
    }
  }
  return best;
}

/** Hover chrome: date · value · Δ vs previous point (no second axis). */
export function formatBridgeNetWorthTrendHover(params: {
  date: string | undefined;
  value: number;
  delta: number | null;
  currency: string;
  formatLocale?: string;
}): {
  dateLabel: string | null;
  valueLabel: string;
  deltaLabel: string | null;
} {
  const dateLabel = params.date
    ? formatDateDayMonth(params.date, params.formatLocale)
    : null;
  const valueLabel = formatMoney(
    params.value,
    params.currency,
    false,
    params.formatLocale,
  );
  const deltaLabel =
    params.delta == null
      ? null
      : formatSignedMoney(params.delta, params.currency, params.formatLocale);
  return { dateLabel, valueLabel, deltaLabel };
}
