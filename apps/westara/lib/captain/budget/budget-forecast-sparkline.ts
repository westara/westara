/** Twelve plan points, January through December. Missing months are zero. */
export function budgetForecastSparkValues(
  byMonth: Record<number, number> | null | undefined,
): number[] {
  return Array.from({ length: 12 }, (_, index) => {
    const value = byMonth?.[index + 1] ?? 0;
    return Number.isFinite(value) ? value : 0;
  });
}

export type BudgetForecastSparkPoint = { x: number; y: number };

/**
 * One ink line. Zero stays in the frame, so a flat plan sits high and a
 * skipped month drops. A net series can cross that zero line.
 */
export function budgetForecastSparkPoints(
  values: readonly number[],
  width: number,
  height: number,
  options?: { includeZero?: boolean },
): BudgetForecastSparkPoint[] {
  if (values.length === 0 || width <= 0 || height <= 0) return [];
  const pad = 1.5;
  const innerW = Math.max(0, width - pad * 2);
  const innerH = Math.max(0, height - pad * 2);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (options?.includeZero !== false) {
    min = Math.min(min, 0);
    max = Math.max(max, 0);
  }
  const span = max - min || 1;
  return values.map((value, index) => {
    const x =
      values.length === 1
        ? pad + innerW / 2
        : pad + (index / (values.length - 1)) * innerW;
    const y = pad + innerH - ((value - min) / span) * innerH;
    return { x, y };
  });
}

export type BudgetForecastNetSide = "below" | "above" | "cross";

export type BudgetForecastNetFrame = {
  points: BudgetForecastSparkPoint[];
  /** Screen y of zero. Above this line the month is short. */
  zeroY: number;
  side: BudgetForecastNetSide;
};

const SPARK_PAD = 1.5;

function sparkX(index: number, count: number, width: number): number {
  const innerW = Math.max(0, width - SPARK_PAD * 2);
  if (count <= 1) return SPARK_PAD + innerW / 2;
  return SPARK_PAD + (index / (count - 1)) * innerW;
}

function sparkY(
  value: number,
  min: number,
  max: number,
  top: number,
  bottom: number,
): number {
  const span = max - min || 1;
  return bottom - ((value - min) / span) * (bottom - top);
}

/**
 * Leftover line with a visible zero.
 * A year that never crosses zero keeps a gap under or over that line,
 * and the wiggle still uses the rest of the frame.
 */
export function budgetForecastNetFrame(
  values: readonly number[],
  width: number,
  height: number,
): BudgetForecastNetFrame | null {
  if (values.length === 0 || width <= 0 || height <= 0) return null;
  const innerBottom = height - SPARK_PAD;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const side: BudgetForecastNetSide =
    max < 0 ? "below" : min > 0 ? "above" : "cross";

  if (side === "below") {
    const top = SPARK_PAD + (innerBottom - SPARK_PAD) * 0.32;
    return {
      side,
      zeroY: SPARK_PAD,
      points: values.map((value, index) => ({
        x: sparkX(index, values.length, width),
        y: sparkY(value, min, max, top, innerBottom),
      })),
    };
  }

  if (side === "above") {
    const bottom = SPARK_PAD + (innerBottom - SPARK_PAD) * 0.68;
    return {
      side,
      zeroY: innerBottom,
      points: values.map((value, index) => ({
        x: sparkX(index, values.length, width),
        y: sparkY(value, min, max, SPARK_PAD, bottom),
      })),
    };
  }

  const domainMin = Math.min(min, 0);
  const domainMax = Math.max(max, 0);
  return {
    side,
    zeroY: sparkY(0, domainMin, domainMax, SPARK_PAD, innerBottom),
    points: values.map((value, index) => ({
      x: sparkX(index, values.length, width),
      y: sparkY(value, domainMin, domainMax, SPARK_PAD, innerBottom),
    })),
  };
}

/** Y of zero on the same scale as `budgetForecastSparkPoints`. */
export function budgetForecastSparkZeroY(
  values: readonly number[],
  width: number,
  height: number,
): number | null {
  if (width <= 0 || height <= 0) return null;
  const pad = 1.5;
  const innerH = Math.max(0, height - pad * 2);
  const sample = values.length > 0 ? values : [0];
  const min = Math.min(...sample, 0);
  const max = Math.max(...sample, 0);
  const span = max - min || 1;
  return pad + innerH - ((0 - min) / span) * innerH;
}

export function budgetForecastSparkLine(
  points: readonly BudgetForecastSparkPoint[],
): string {
  return points
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"}${point.x.toFixed(2)} ${point.y.toFixed(2)}`,
    )
    .join(" ");
}

/** Closed shape from the line down to the zero crossing of the same scale. */
export function budgetForecastSparkArea(
  points: readonly BudgetForecastSparkPoint[],
  zeroY: number,
): string {
  if (points.length === 0) return "";
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return "";
  const line = budgetForecastSparkLine(points);
  return `${line} L${last.x.toFixed(2)} ${zeroY.toFixed(2)} L${first.x.toFixed(2)} ${zeroY.toFixed(2)} Z`;
}
