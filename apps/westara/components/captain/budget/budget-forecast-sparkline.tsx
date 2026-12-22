import { useId } from "react";

import {
  budgetForecastNetFrame,
  budgetForecastSparkArea,
  budgetForecastSparkLine,
  budgetForecastSparkPoints,
} from "@/lib/captain/budget/budget-forecast-sparkline";
import { cn } from "@/lib/utils";

type BudgetForecastSparklineProps = {
  values: readonly number[];
  /** Zero-based month to mark. Omitted draws the line only. */
  markIndex?: number;
  width: number;
  height: number;
  /** `net` is what is left each month, against a zero line. `ink` is a plan line. */
  tone?: "ink" | "net";
  className?: string;
};

export function BudgetForecastSparkline({
  values,
  markIndex,
  width,
  height,
  tone = "ink",
  className,
}: BudgetForecastSparklineProps) {
  const washId = useId().replace(/:/g, "");
  const net =
    tone === "net" ? budgetForecastNetFrame(values, width, height) : null;
  const points =
    net?.points ?? budgetForecastSparkPoints(values, width, height);
  const line = budgetForecastSparkLine(points);
  if (!line) return null;
  const plotBottom = Math.max(0, height - 1.5);
  const area =
    net?.side === "below"
      ? budgetForecastSparkArea(points, plotBottom)
      : net?.side === "above"
        ? budgetForecastSparkArea(points, net.zeroY)
        : "";
  const mark =
    net && markIndex != null && markIndex >= 0 && markIndex < points.length
      ? points[markIndex]
      : null;
  const netSum = values.reduce((sum, value) => sum + value, 0);
  const netClass =
    net?.side === "above" || (net?.side === "cross" && netSum >= 0)
      ? "budget-forecast-spark--net"
      : "budget-forecast-spark--under";

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className={cn(
        "shrink-0",
        tone === "net" ? netClass : "text-foreground/55",
        className,
      )}
      role="presentation"
      focusable="false"
      aria-hidden
      style={tone === "net" ? { width: "100%", height: "100%" } : undefined}
    >
      {area ? (
        <defs>
          <linearGradient id={washId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
            <stop offset="55%" stopColor="currentColor" stopOpacity="0.06" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
      ) : null}
      {net ? (
        <line
          x1={1.5}
          x2={Math.max(1.5, width - 1.5)}
          y1={net.zeroY}
          y2={net.zeroY}
          stroke="color-mix(in srgb, var(--foreground) 35%, transparent)"
          strokeWidth={1}
        />
      ) : null}
      {area ? <path d={area} fill={`url(#${washId})`} /> : null}
      <path
        d={line}
        fill="none"
        stroke="currentColor"
        strokeWidth={tone === "net" ? 1.75 : 1.25}
        strokeLinejoin="round"
        strokeLinecap="butt"
      />
      {mark ? (
        <circle
          cx={mark.x}
          cy={mark.y}
          r={tone === "net" ? 2.25 : 1.6}
          fill="currentColor"
        />
      ) : null}
    </svg>
  );
}
