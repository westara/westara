"use client";

import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";

import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
} from "@/components/ui/chart";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  CHART_BENCHMARK_INDEX,
  CHART_CAPTAIN_GOLD,
} from "@/lib/captain/core/chart-colors-shared";
import {
  formatDate,
  formatDateDayMonth,
  formatEurAxisTick,
} from "@/lib/captain/core/formatters";
import type { BenchmarkChartPoint } from "@/lib/captain/reports/benchmark-shared";
import { REPORTS_CHART_SHELL_CLASS } from "@/lib/captain/reports/reports-ui-shared";

/** Air above and below the lines, as a share of their range. */
const Y_PADDING = 0.08;

type BenchmarkWealthChartProps = {
  points: readonly BenchmarkChartPoint[];
  yoursLabel: string;
  indexLabel: string;
  differenceLabel: string;
  /** Screen-reader summary of the last night. */
  ariaLabel: string;
};

function yDomain(points: readonly BenchmarkChartPoint[]): [number, number] {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const point of points) {
    min = Math.min(min, point.yours, point.index);
    max = Math.max(max, point.yours, point.index);
  }
  const pad = Math.max((max - min) * Y_PADDING, Math.abs(max) * 0.01, 1);
  return [min - pad, max + pad];
}

/** Your line (gold) next to the same money in the index (blue, dashed). */
export function BenchmarkWealthChart({
  points,
  yoursLabel,
  indexLabel,
  differenceLabel,
  ariaLabel,
}: BenchmarkWealthChartProps) {
  const { formatLocale } = useFormatBaseMoney();
  const isMobile = useIsMobile();
  const config = useMemo(
    () =>
      ({
        yours: { label: yoursLabel, ...CHART_CAPTAIN_GOLD },
        index: { label: indexLabel, ...CHART_BENCHMARK_INDEX },
      }) satisfies ChartConfig,
    [yoursLabel, indexLabel],
  );
  const domain = useMemo(() => yDomain(points), [points]);

  return (
    <figure className={REPORTS_CHART_SHELL_CLASS} data-testid="benchmark-chart">
      <figcaption className="sr-only">{ariaLabel}</figcaption>
      <ChartContainer
        config={config}
        className="h-[16rem] w-full md:h-[20rem]"
        aria-hidden
      >
        <LineChart
          data={[...points]}
          margin={{ left: 4, right: 12, top: 12, bottom: 4 }}
        >
          <CartesianGrid
            vertical={false}
            strokeDasharray="3 3"
            className="stroke-border/30"
          />
          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={false}
            tickMargin={10}
            minTickGap={32}
            tickFormatter={(value) =>
              formatDateDayMonth(String(value), formatLocale)
            }
            className="captain-type-meta text-muted-foreground"
          />
          <YAxis
            domain={domain}
            tickLine={false}
            axisLine={false}
            width={52}
            tickFormatter={(value) => formatEurAxisTick(Number(value))}
            className="captain-type-meta text-muted-foreground"
          />
          <ChartTooltip
            allowEscapeViewBox={isMobile ? { x: false, y: false } : undefined}
            content={
              <BenchmarkTooltip
                yoursLabel={yoursLabel}
                indexLabel={indexLabel}
                differenceLabel={differenceLabel}
              />
            }
          />
          <ChartLegend
            content={<ChartLegendContent />}
            itemSorter={(item) => (item.dataKey === "yours" ? 0 : 1)}
          />
          <Line
            type="monotone"
            dataKey="index"
            stroke="var(--color-index)"
            strokeWidth={2}
            strokeDasharray="6 4"
            dot={false}
            isAnimationActive={false}
            activeDot={{
              r: 4,
              fill: "var(--color-index)",
              stroke: "var(--background)",
              strokeWidth: 2,
            }}
          />
          <Line
            type="monotone"
            dataKey="yours"
            stroke="var(--color-yours)"
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
            activeDot={{
              r: 4,
              fill: "var(--color-yours)",
              stroke: "var(--background)",
              strokeWidth: 2,
            }}
          />
        </LineChart>
      </ChartContainer>
    </figure>
  );
}

type BenchmarkTooltipProps = {
  yoursLabel: string;
  indexLabel: string;
  differenceLabel: string;
  /** Injected by Recharts. */
  active?: boolean;
  payload?: readonly { payload?: BenchmarkChartPoint }[];
};

function BenchmarkTooltip({
  yoursLabel,
  indexLabel,
  differenceLabel,
  active,
  payload,
}: BenchmarkTooltipProps) {
  const { money, signed, formatLocale } = useFormatBaseMoney();
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  const rows = [
    { key: "yours", label: yoursLabel, value: money(point.yours) },
    { key: "index", label: indexLabel, value: money(point.index) },
    {
      key: "difference",
      label: differenceLabel,
      value: signed(point.yours - point.index),
    },
  ];
  return (
    <div className="grid min-w-[12rem] gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <p className="font-medium">{formatDate(point.date, formatLocale)}</p>
      {rows.map((row) => (
        <div key={row.key} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            {row.key === "difference" ? null : (
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-[2px]"
                style={{ backgroundColor: `var(--color-${row.key})` }}
              />
            )}
            {row.label}
          </span>
          <span className="font-mono tabular-nums text-foreground">
            {row.value}
          </span>
        </div>
      ))}
    </div>
  );
}
