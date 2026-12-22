/**
 * Übersicht wealth line, display-only smoothing.
 * 1. daily closes (last value per calendar day, the tape's own YYYY-MM-DD),
 * 2. centred 3-day mean with first and last pinned,
 * 3. LTTB down to 80 points (60 below ~90 days, raw daily at ≤80 days),
 * 4. monotone cubic (Fritsch–Carlson, like d3.curveMonotoneX) — never
 *    overshoots a data point, so no fake highs or lows.
 * Scrub reads the raw daily close; nothing here changes a stored number.
 */
import {
  BRIDGE_NET_WORTH_SERIES_PAD,
  BRIDGE_NET_WORTH_SERIES_VIEW_H,
  BRIDGE_NET_WORTH_SERIES_VIEW_W,
  type BridgeNetWorthSeriesPoint,
} from "@/lib/captain/bridge/family-wealth-shared";

/** LTTB target for long ranges. */
export const NET_WORTH_SMOOTH_MAX_POINTS = 80;
/** LTTB target when the range has fewer than ~90 days. */
export const NET_WORTH_SMOOTH_SHORT_POINTS = 60;
/** Below this many daily closes the short target applies. */
export const NET_WORTH_SMOOTH_SHORT_DAYS = 90;

export type NetWorthDailyCloses = {
  values: number[];
  /** YYYY-MM-DD per close; empty strings when the tape had no dates. */
  dates: string[];
};

/** Last finite value per calendar day. Without dates every value is a day. */
export function netWorthDailyCloses(
  values: readonly number[],
  dates: readonly string[],
): NetWorthDailyCloses {
  const out: NetWorthDailyCloses = { values: [], dates: [] };
  const dated = dates.length === values.length;
  for (let i = 0; i < values.length; i++) {
    const value = values[i];
    if (value == null || !Number.isFinite(value)) continue;
    const day = dated ? (dates[i] ?? "").slice(0, 10) : "";
    const lastDay = out.dates.at(-1);
    if (dated && day !== "" && lastDay === day) {
      out.values[out.values.length - 1] = value;
    } else {
      out.values.push(value);
      out.dates.push(day);
    }
  }
  return out;
}

/** Centred 3-point mean; first and last stay the real values. */
export function centredMean3(values: readonly number[]): number[] {
  const n = values.length;
  if (n < 3) return values.slice();
  return values.map((value, i) => {
    if (i === 0 || i === n - 1) return value;
    const prev = values[i - 1] ?? value;
    const next = values[i + 1] ?? value;
    return (prev + value + next) / 3;
  });
}

/** LTTB target for a series of `days` daily closes; null = keep every day. */
export function netWorthSmoothTarget(days: number): number | null {
  if (days <= NET_WORTH_SMOOTH_MAX_POINTS) return null;
  return days < NET_WORTH_SMOOTH_SHORT_DAYS
    ? NET_WORTH_SMOOTH_SHORT_POINTS
    : NET_WORTH_SMOOTH_MAX_POINTS;
}

/**
 * Largest-Triangle-Three-Buckets over evenly spaced x. Returns the kept
 * indices (ascending, always the first and the last).
 */
export function lttbIndices(
  values: readonly number[],
  threshold: number,
): number[] {
  const n = values.length;
  if (threshold >= n || threshold < 3) {
    return Array.from({ length: n }, (_, i) => i);
  }
  const kept: number[] = [0];
  const every = (n - 2) / (threshold - 2);
  let a = 0;
  for (let bucket = 0; bucket < threshold - 2; bucket++) {
    const avgStart = Math.floor((bucket + 1) * every) + 1;
    const avgEnd = Math.min(Math.floor((bucket + 2) * every) + 1, n);
    let avgX = 0;
    let avgY = 0;
    const avgLen = Math.max(1, avgEnd - avgStart);
    for (let i = avgStart; i < avgEnd; i++) {
      avgX += i;
      avgY += values[i] ?? 0;
    }
    if (avgEnd > avgStart) {
      avgX /= avgLen;
      avgY /= avgLen;
    } else {
      avgX = n - 1;
      avgY = values[n - 1] ?? 0;
    }
    const rangeStart = Math.floor(bucket * every) + 1;
    const rangeEnd = Math.floor((bucket + 1) * every) + 1;
    const ax = a;
    const ay = values[a] ?? 0;
    let maxArea = -1;
    let next = rangeStart;
    for (let i = rangeStart; i < rangeEnd; i++) {
      const area = Math.abs(
        (ax - avgX) * ((values[i] ?? 0) - ay) - (ax - i) * (avgY - ay),
      );
      if (area > maxArea) {
        maxArea = area;
        next = i;
      }
    }
    kept.push(next);
    a = next;
  }
  kept.push(n - 1);
  return kept;
}

export type SmoothedNetWorthSeries = {
  /** Raw daily closes (scrub and the y-scale read these). */
  daily: NetWorthDailyCloses;
  /** 3-day mean per day (same length as `daily.values`). */
  mean: number[];
  /** Daily indices drawn on the line (≤ 80, first and last included). */
  drawn: number[];
  /** Drawn points in view units; `index` is the daily index. */
  points: BridgeNetWorthSeriesPoint[];
  min: number;
  max: number;
};

function viewY(
  value: number,
  min: number,
  max: number,
  height: number,
  pad: typeof BRIDGE_NET_WORTH_SERIES_PAD,
): number {
  const plotH = height - pad.top - pad.bottom;
  if (max === min) return pad.top + plotH / 2;
  return pad.top + plotH - ((value - min) / (max - min)) * plotH;
}

/** x of a daily index in view units. */
export function smoothedNetWorthX(
  index: number,
  days: number,
  width = BRIDGE_NET_WORTH_SERIES_VIEW_W,
  pad: typeof BRIDGE_NET_WORTH_SERIES_PAD = BRIDGE_NET_WORTH_SERIES_PAD,
): number {
  const plotW = width - pad.left - pad.right;
  return days <= 1 ? pad.left : pad.left + (index / (days - 1)) * plotW;
}

/** Full §5 pipeline. Null when fewer than two daily closes exist. */
export function buildSmoothedNetWorthSeries(
  values: readonly number[],
  dates: readonly string[],
  width = BRIDGE_NET_WORTH_SERIES_VIEW_W,
  height = BRIDGE_NET_WORTH_SERIES_VIEW_H,
  pad: typeof BRIDGE_NET_WORTH_SERIES_PAD = BRIDGE_NET_WORTH_SERIES_PAD,
): SmoothedNetWorthSeries | null {
  const daily = netWorthDailyCloses(values, dates);
  const days = daily.values.length;
  if (days < 2) return null;
  const mean = centredMean3(daily.values);
  const target = netWorthSmoothTarget(days);
  const drawn =
    target == null
      ? Array.from({ length: days }, (_, i) => i)
      : lttbIndices(mean, target);
  // Same y-scale as before: min/max of the raw closes, start included.
  const min = Math.min(...daily.values);
  const max = Math.max(...daily.values);
  const points = drawn.map((index) => {
    const value = mean[index] ?? 0;
    return {
      x: smoothedNetWorthX(index, days, width, pad),
      y: viewY(value, min, max, height, pad),
      value,
      index,
    };
  });
  return { daily, mean, drawn, points, min, max };
}

/** y (view units) of the 3-day mean at a daily index — the scrub marker. */
export function smoothedNetWorthMarkerY(
  series: SmoothedNetWorthSeries,
  index: number,
  height = BRIDGE_NET_WORTH_SERIES_VIEW_H,
  pad: typeof BRIDGE_NET_WORTH_SERIES_PAD = BRIDGE_NET_WORTH_SERIES_PAD,
): number {
  return viewY(series.mean[index] ?? 0, series.min, series.max, height, pad);
}

/** Nearest daily index to a view x (scrub reads the raw close there). */
export function nearestSmoothedNetWorthDay(
  days: number,
  viewX: number,
  width = BRIDGE_NET_WORTH_SERIES_VIEW_W,
  pad: typeof BRIDGE_NET_WORTH_SERIES_PAD = BRIDGE_NET_WORTH_SERIES_PAD,
): number {
  if (days <= 1) return 0;
  const plotW = width - pad.left - pad.right;
  const t = (viewX - pad.left) / plotW;
  return Math.min(days - 1, Math.max(0, Math.round(t * (days - 1))));
}

/** Fritsch–Carlson tangents (d3.curveMonotoneX). */
function monotoneTangents(
  points: readonly { x: number; y: number }[],
): number[] {
  const n = points.length;
  const slopes: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const p = points[i];
    const q = points[i + 1];
    if (!p || !q) {
      slopes.push(0);
      continue;
    }
    const dx = q.x - p.x;
    slopes.push(dx === 0 ? 0 : (q.y - p.y) / dx);
  }
  const m: number[] = new Array(n).fill(0);
  m[0] = slopes[0] ?? 0;
  m[n - 1] = slopes[n - 2] ?? 0;
  for (let i = 1; i < n - 1; i++) {
    const s0 = slopes[i - 1] ?? 0;
    const s1 = slopes[i] ?? 0;
    m[i] = s0 * s1 <= 0 ? 0 : (s0 + s1) / 2;
  }
  for (let i = 0; i < n - 1; i++) {
    const s = slopes[i] ?? 0;
    if (s === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = (m[i] ?? 0) / s;
    const b = (m[i + 1] ?? 0) / s;
    const h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      m[i] = t * a * s;
      m[i + 1] = t * b * s;
    }
  }
  return m;
}

/** Monotone cubic path through the points (no overshoot between points). */
export function buildMonotoneSeriesPath(
  points: readonly { x: number; y: number }[],
): string | null {
  if (points.length < 2) return null;
  const first = points[0];
  if (!first) return null;
  const m = monotoneTangents(points);
  const parts = [`M ${first.x.toFixed(2)},${first.y.toFixed(2)}`];
  for (let i = 0; i < points.length - 1; i++) {
    const p = points[i];
    const q = points[i + 1];
    if (!p || !q) continue;
    const dx = (q.x - p.x) / 3;
    parts.push(
      `C ${(p.x + dx).toFixed(2)},${(p.y + (m[i] ?? 0) * dx).toFixed(2)} ${(q.x - dx).toFixed(2)},${(q.y - (m[i + 1] ?? 0) * dx).toFixed(2)} ${q.x.toFixed(2)},${q.y.toFixed(2)}`,
    );
  }
  return parts.join(" ");
}

/** Last point moved `insetView` left so the end disc is not clipped. */
function withEndInset(
  points: readonly BridgeNetWorthSeriesPoint[],
  insetView: number,
): BridgeNetWorthSeriesPoint[] {
  if (!(insetView > 0) || points.length < 2) return points.slice();
  const last = points.at(-1);
  const prev = points.at(-2);
  if (!last || !prev) return points.slice();
  const inset = Math.min(insetView, Math.max(0, last.x - prev.x - 0.75));
  if (inset <= 0) return points.slice();
  const next = points.slice();
  next[next.length - 1] = { ...last, x: last.x - inset };
  return next;
}

/** Stroke + area for the smoothed series (same shape contract as before). */
export function buildSmoothedNetWorthPaths(
  points: readonly BridgeNetWorthSeriesPoint[],
  insetView = 0,
  height = BRIDGE_NET_WORTH_SERIES_VIEW_H,
  pad: typeof BRIDGE_NET_WORTH_SERIES_PAD = BRIDGE_NET_WORTH_SERIES_PAD,
): { line: string; area: string; endX: number; endY: number } | null {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;
  const drawn = withEndInset(points, insetView);
  const end = drawn.at(-1);
  const line = buildMonotoneSeriesPath(drawn);
  if (!line || !end) return null;
  const floor = height - pad.bottom;
  const ledge =
    end.x < last.x ? ` L ${last.x.toFixed(2)},${end.y.toFixed(2)}` : "";
  const area = `${line}${ledge} L ${last.x.toFixed(2)},${floor.toFixed(2)} L ${first.x.toFixed(2)},${floor.toFixed(2)} Z`;
  return { line, area, endX: end.x, endY: end.y };
}
