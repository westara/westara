"use client";

import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";

import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useIsMobile } from "@/hooks/use-mobile";
import { useReportsCopy } from "@/hooks/use-reports-copy";
import {
  CHART_CAPTAIN_GOLD,
  CHART_NET_PNL,
} from "@/lib/captain/core/chart-colors-shared";
import { formatEurAxisTick } from "@/lib/captain/core/formatters";
import {
  CAPTAIN_FILTER_CHIP_ACTIVE_CLASS,
  CAPTAIN_FILTER_CHIP_IDLE_CLASS,
} from "@/lib/captain/core/ui-classes-shared";
import type { RealizedChartPoint } from "@/lib/captain/reports/realized-report-shared";
import { REPORTS_CHART_SHELL_CLASS } from "@/lib/captain/reports/reports-ui-shared";
import { cn } from "@/lib/utils";

type RealizedPnlView = "gross" | "net";

type RealizedPnlChartProps = {
  series: RealizedChartPoint[];
};

export function RealizedPnlChart({ series }: RealizedPnlChartProps) {
  const copy = useReportsCopy();
  const { signed } = useFormatBaseMoney();
  const isMobile = useIsMobile();
  const [view, setView] = useState<RealizedPnlView>("net");
  const dataKey = view === "gross" ? "grossPnl" : "netPnl";
  const gradientId = view === "gross" ? "realizedGrossFill" : "realizedNetFill";

  const grossChartConfig = useMemo(
    () =>
      ({
        grossPnl: {
          label: copy.charts.realized.series.grossPnl,
          ...CHART_CAPTAIN_GOLD,
        },
      }) satisfies ChartConfig,
    [copy.charts.realized.series.grossPnl],
  );

  const netChartConfig = useMemo(
    () =>
      ({
        netPnl: {
          label: copy.charts.realized.series.netPnl,
          ...(isMobile ? CHART_CAPTAIN_GOLD : CHART_NET_PNL),
        },
      }) satisfies ChartConfig,
    [copy.charts.realized.series.netPnl, isMobile],
  );

  const chartConfig = view === "gross" ? grossChartConfig : netChartConfig;

  return (
    <div className={REPORTS_CHART_SHELL_CLASS}>
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="font-[family-name:var(--font-captain-display)] text-sm font-semibold tracking-tight">
          {copy.charts.realized.title}
        </p>
        <div
          className="inline-flex rounded-lg border border-border/60 bg-muted/20 p-0.5"
          role="tablist"
          aria-label={copy.charts.realized.viewAria}
        >
          {(["net", "gross"] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={view === option}
              onClick={() => setView(option)}
              className={cn(
                "rounded-md px-2.5 py-1 font-mono text-sm font-semibold capitalize transition-colors md:text-xs",
                view === option
                  ? CAPTAIN_FILTER_CHIP_ACTIVE_CLASS
                  : CAPTAIN_FILTER_CHIP_IDLE_CLASS,
              )}
            >
              {copy.charts.realized.views[option]}
            </button>
          ))}
        </div>
      </div>

      {series.length < 2 ? (
        <p className="flex h-[220px] items-center justify-center text-sm text-muted-foreground">
          {copy.charts.realized.empty}
        </p>
      ) : (
        <ChartContainer config={chartConfig} className="h-[220px] w-full">
          <AreaChart
            data={series}
            margin={{ left: 0, right: 8, top: 8, bottom: 0 }}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor={`var(--color-${dataKey})`}
                  stopOpacity={0.35}
                />
                <stop
                  offset="100%"
                  stopColor={`var(--color-${dataKey})`}
                  stopOpacity={0.02}
                />
              </linearGradient>
            </defs>
            <CartesianGrid
              vertical={false}
              strokeDasharray="3 3"
              className="stroke-border/40"
            />
            <XAxis
              dataKey="year"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={56}
              tickFormatter={(v) => formatEurAxisTick(Number(v))}
            />
            <ChartTooltip
              allowEscapeViewBox={isMobile ? { x: false, y: false } : undefined}
              content={
                <ChartTooltipContent
                  formatter={(value) => signed(Number(value))}
                />
              }
            />
            <Area
              type="monotone"
              dataKey={dataKey}
              stroke={`var(--color-${dataKey})`}
              fill={`url(#${gradientId})`}
              strokeWidth={2}
              dot={{ r: 3, fill: `var(--color-${dataKey})` }}
            />
          </AreaChart>
        </ChartContainer>
      )}
    </div>
  );
}
