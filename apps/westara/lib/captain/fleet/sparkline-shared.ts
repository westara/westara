/** Client-safe sparkline helpers — no database imports. */

import { priceFeedCacheKey } from "@/lib/captain/pricing/price-lookup-shared";

/** ~6 calendar months of trading days shown in the fleet Trend column. */
export const SPARKLINE_POINTS = 126;

export const SPARKLINE_WIDTH = 96;
export const SPARKLINE_HEIGHT = 20;

/** Taller tape for Focus two-line rows. */
export const SPARKLINE_FOCUS_WIDTH = 120;
export const SPARKLINE_FOCUS_HEIGHT = 32;

/**
 * Phone position card. Half a card wide, tall enough that the 6-month
 * move stays a shape instead of a stretched hairline.
 */
export const SPARKLINE_CARD_WIDTH = 168;
export const SPARKLINE_CARD_HEIGHT = 36;
/** Keeps the stroke off the viewBox edge. */
export const SPARKLINE_CARD_INSET = 2;

export const sparklineInstrumentKey = priceFeedCacheKey;

/** Build SVG polyline points for a normalized mini chart. */
export function buildSparklinePolyline(
  values: number[],
  width = SPARKLINE_WIDTH,
  height = SPARKLINE_HEIGHT,
  inset = 0,
): string | null {
  if (values.length < 2) return null;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const lastIndex = values.length - 1;
  const plotWidth = width - inset * 2;
  const plotHeight = height - inset * 2;

  return values
    .map((value, index) => {
      const x = inset + (index / lastIndex) * plotWidth;
      const y = inset + plotHeight - ((value - min) / range) * plotHeight;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
}

/** Line points closed to the baseline, for the fade under the stroke. */
export function buildSparklineAreaPoints(
  values: number[],
  width = SPARKLINE_WIDTH,
  height = SPARKLINE_HEIGHT,
  inset = 0,
): string | null {
  const line = buildSparklinePolyline(values, width, height, inset);
  if (!line) return null;
  const firstX = line.slice(0, line.indexOf(","));
  const lastPair = line.slice(line.lastIndexOf(" ") + 1);
  const lastX = lastPair.slice(0, lastPair.indexOf(","));
  const floor = height.toFixed(2);
  return `${line} ${lastX},${floor} ${firstX},${floor}`;
}

export function sparklineTrend(values: number[]): "up" | "down" | "flat" {
  if (values.length < 2) return "flat";
  const first = values[0];
  const last = values[values.length - 1];
  if (last > first) return "up";
  if (last < first) return "down";
  return "flat";
}
