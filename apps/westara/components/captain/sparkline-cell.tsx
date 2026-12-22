"use client";

import { useId } from "react";

import {
  buildSparklineAreaPoints,
  buildSparklinePolyline,
  SPARKLINE_CARD_HEIGHT,
  SPARKLINE_CARD_INSET,
  SPARKLINE_CARD_WIDTH,
  SPARKLINE_FOCUS_HEIGHT,
  SPARKLINE_FOCUS_WIDTH,
  SPARKLINE_HEIGHT,
  SPARKLINE_POINTS,
  SPARKLINE_WIDTH,
  sparklineTrend,
} from "@/lib/captain/fleet/sparkline-shared";
import { cn } from "@/lib/utils";

type SparklineCellProps = {
  values: number[] | null | undefined;
  className?: string;
  /** Focus rows are taller. Card is a half-width phone tape with its shape kept. */
  size?: "table" | "focus" | "card";
};

export function SparklineCell({
  values,
  className,
  size = "table",
}: SparklineCellProps) {
  const gradientId = `fleet-spark-${useId().replace(/:/g, "")}`;
  const series = values?.filter((value) => Number.isFinite(value)) ?? [];
  const card = size === "card";
  const width = card
    ? SPARKLINE_CARD_WIDTH
    : size === "focus"
      ? SPARKLINE_FOCUS_WIDTH
      : SPARKLINE_WIDTH;
  const height = card
    ? SPARKLINE_CARD_HEIGHT
    : size === "focus"
      ? SPARKLINE_FOCUS_HEIGHT
      : SPARKLINE_HEIGHT;
  const inset = card ? SPARKLINE_CARD_INSET : 0;
  const fluid = size === "focus";
  const points = buildSparklinePolyline(series, width, height, inset);
  const area = buildSparklineAreaPoints(series, width, height, inset);
  if (!points) {
    return <span className="text-sm text-muted-foreground">—</span>;
  }

  const trend = sparklineTrend(series);
  const periodLabel =
    series.length >= SPARKLINE_POINTS ? "6-month" : `${series.length}-day`;

  return (
    <svg
      width={card ? undefined : fluid ? "100%" : width}
      height={card ? undefined : height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio={fluid ? "none" : "xMinYMid meet"}
      className={cn(
        card && "block h-auto w-1/2 max-w-44",
        fluid && "block w-full",
        !card && !fluid && "shrink-0",
        className,
      )}
      style={
        card
          ? {
              aspectRatio: `${SPARKLINE_CARD_WIDTH} / ${SPARKLINE_CARD_HEIGHT}`,
            }
          : undefined
      }
      aria-label={`${periodLabel} price trend ${trend}`}
      role="img"
    >
      <defs>
        <linearGradient
          id={gradientId}
          x1="0"
          y1="0"
          x2="0"
          y2="1"
          gradientUnits="objectBoundingBox"
        >
          <stop offset="0%" className="fleet-sparkline__wash-top" />
          <stop offset="42%" className="fleet-sparkline__wash-mid" />
          <stop offset="72%" className="fleet-sparkline__wash-floor" />
        </linearGradient>
      </defs>
      {area ? <polygon points={area} fill={`url(#${gradientId})`} /> : null}
      <polyline
        points={points}
        fill="none"
        className="stroke-[1.5] stroke-muted-foreground"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
