/**
 * The three quiet prices on the Übersicht wealth line: the range's high and
 * low at the points where they happened, and the average on its dashed line.
 * Positions are view units (320 × 100). Values are the raw daily closes, the
 * same ones the scrub reads.
 */

import {
  BRIDGE_NET_WORTH_SERIES_VIEW_H,
  BRIDGE_NET_WORTH_SERIES_VIEW_W,
  bridgeNetWorthMeanY,
} from "@/lib/captain/bridge/family-wealth-shared";
import {
  type SmoothedNetWorthSeries,
  smoothedNetWorthMarkerY,
  smoothedNetWorthX,
} from "@/lib/captain/bridge/net-worth-smoothing-shared";

export type NetWorthChartLabel = {
  kind: "high" | "low" | "mean";
  value: number;
  x: number;
  y: number;
  /** Which edge of the text sits on `x`, so it never leaves the card. */
  align: "start" | "center" | "end";
  /** The text sits above or below `y`. */
  side: "above" | "below";
};

type Size = { width: number; height: number };

/** Text box at 11px mono with a little air, in CSS pixels. */
const LABEL_W_PX = 84;
const LABEL_H_PX = 20;

type Box = { x1: number; x2: number; y1: number; y2: number };

function labelBox(
  label: Pick<NetWorthChartLabel, "x" | "y" | "align" | "side">,
  w: number,
  h: number,
): Box {
  const x1 =
    label.align === "start"
      ? label.x
      : label.align === "end"
        ? label.x - w
        : label.x - w / 2;
  const y1 = label.side === "above" ? label.y - h : label.y;
  return { x1, x2: x1 + w, y1, y2: y1 + h };
}

/** Highest and lowest y the line reaches between two x. */
function lineSpan(
  points: readonly { x: number; y: number }[],
  x1: number,
  x2: number,
): { top: number; bottom: number } | null {
  let top = Number.POSITIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (!a || !b || b.x < x1 || a.x > x2) continue;
    const at = (x: number) =>
      b.x === a.x ? b.y : a.y + ((x - a.x) / (b.x - a.x)) * (b.y - a.y);
    const from = at(Math.max(a.x, x1));
    const to = at(Math.min(b.x, x2));
    top = Math.min(top, from, to);
    bottom = Math.max(bottom, from, to);
  }
  return Number.isFinite(top) ? { top, bottom } : null;
}

/** Vertical gap between a box and the line above or below it; ≤ 0 = touches. */
function clearance(
  box: Box,
  points: readonly { x: number; y: number }[],
): number {
  const span = lineSpan(points, box.x1, box.x2);
  if (!span) return Number.POSITIVE_INFINITY;
  return Math.max(box.y1 - span.bottom, span.top - box.y2);
}

function overlaps(a: Box, b: Box): boolean {
  return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
}

/**
 * Empty while the plot is not measured and for a flat line, where high, low
 * and average are one price: the total above. The average steps aside when
 * neither end of its line has room.
 */
export function netWorthChartLabels(
  smooth: SmoothedNetWorthSeries,
  size: Size,
): NetWorthChartLabel[] {
  const { values } = smooth.daily;
  if (size.width <= 0 || size.height <= 0 || smooth.max === smooth.min) {
    return [];
  }
  const w = (LABEL_W_PX / size.width) * BRIDGE_NET_WORTH_SERIES_VIEW_W;
  const h = (LABEL_H_PX / size.height) * BRIDGE_NET_WORTH_SERIES_VIEW_H;

  const extreme = (kind: "high" | "low"): NetWorthChartLabel => {
    const value = kind === "high" ? smooth.max : smooth.min;
    // The latest day at that price, the one the reader remembers.
    const index = values.lastIndexOf(value);
    const x = smoothedNetWorthX(index, values.length);
    const align =
      x < w / 2
        ? "start"
        : x > BRIDGE_NET_WORTH_SERIES_VIEW_W - w / 2
          ? "end"
          : "center";
    const side = kind === "high" ? "above" : "below";
    const point = smoothedNetWorthMarkerY(smooth, index);
    // Clear of the line along the whole text, not only at the day itself.
    const box = labelBox({ x, y: point, align, side }, w, h);
    const span = lineSpan(smooth.points, box.x1, box.x2);
    const y =
      kind === "high"
        ? Math.min(point, span?.top ?? point)
        : Math.max(point, span?.bottom ?? point);
    return { kind, value, x, y, align, side };
  };
  const labels = [extreme("high"), extreme("low")];

  const y = bridgeNetWorthMeanY(values);
  if (y == null) return labels;
  const taken = labels.map((label) => labelBox(label, w, h));
  const value = values.reduce((sum, v) => sum + v, 0) / values.length;
  let best: { label: NetWorthChartLabel; gap: number } | null = null;
  for (const align of ["end", "start"] as const) {
    for (const side of ["above", "below"] as const) {
      const label: NetWorthChartLabel = {
        kind: "mean",
        value,
        x: align === "end" ? BRIDGE_NET_WORTH_SERIES_VIEW_W : 0,
        y,
        align,
        side,
      };
      const box = labelBox(label, w, h);
      if (taken.some((other) => overlaps(box, other))) continue;
      const gap = clearance(box, smooth.points);
      if (gap > 0 && (best == null || gap > best.gap)) best = { label, gap };
    }
  }
  return best ? [...labels, best.label] : labels;
}
