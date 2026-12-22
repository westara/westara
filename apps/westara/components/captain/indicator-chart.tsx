"use client";

import { Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";

import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import {
  CHART_CAPTAIN_GOLD,
  CHART_MACD_CALM,
  CHART_MACD_SIGNAL,
  CHART_MACD_SIGNAL_CALM,
  CHART_RSI,
  CHART_RSI_CALM,
} from "@/lib/captain/core/chart-colors-shared";
import type { IndicatorSeriesPoint } from "@/lib/captain/radar/indicator-series";
import { cn } from "@/lib/utils";

const chartConfig = {
  rsi14: { label: "RSI", ...CHART_RSI },
  macd: { label: "MACD", ...CHART_CAPTAIN_GOLD },
  macdSignal: { label: "Signal", ...CHART_MACD_SIGNAL },
} satisfies ChartConfig;

const calmChartConfig = {
  rsi14: { label: "RSI", ...CHART_RSI_CALM },
  macd: { label: "MACD", ...CHART_MACD_CALM },
  macdSignal: { label: "Signal", ...CHART_MACD_SIGNAL_CALM },
} satisfies ChartConfig;

type IndicatorChartProps = {
  series: IndicatorSeriesPoint[];
  className?: string;
  variant?: "default" | "calm";
};

export function IndicatorChart({
  series,
  className,
  variant = "default",
}: IndicatorChartProps) {
  const calm = variant === "calm";
  const config = calm ? calmChartConfig : chartConfig;
  const hasRsi = series.some((p) => p.rsi14 != null);
  const hasMacd = series.some((p) => p.macd != null);

  if (!hasRsi && !hasMacd) {
    return (
      <div
        className={cn(
          "captain-chart-no-data",
          calm ? "h-[220px]" : "h-[180px]",
          className,
        )}
        role="status"
      >
        <div className="captain-chart-no-data-bars" aria-hidden>
          <span className="captain-chart-no-data-bar h-12" />
          <span className="captain-chart-no-data-bar h-8" />
          <span className="captain-chart-no-data-bar h-10" />
        </div>
        <p className="max-w-[16rem] text-xs leading-relaxed text-muted-foreground">
          RSI and MACD overlays unlock as daily price history accumulates.
        </p>
      </div>
    );
  }

  const chartHeight = calm ? "h-[200px]" : "h-[150px]";
  const labelClass = calm
    ? "mb-4 text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--captain-gold-dim)]"
    : "mb-3 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground";
  const refOpacity = calm ? 0.18 : 0.35;
  const rsiStrokeWidth = calm ? 1.75 : 2;
  const macdStrokeWidth = calm ? 1.75 : 2;
  const signalStrokeWidth = calm ? 1.25 : 1.5;

  return (
    <div
      className={cn(
        calm ? "indicator-chart--calm space-y-0" : "space-y-6",
        className,
      )}
    >
      {hasRsi ? (
        <div className={cn(calm && "captain-indicator-chart-block")}>
          <p className={labelClass}>RSI (14)</p>
          <ChartContainer config={config} className={cn(chartHeight, "w-full")}>
            <LineChart
              data={series}
              margin={
                calm
                  ? { left: 4, right: 12, top: 8, bottom: 4 }
                  : { left: 0, right: 8, top: 4 }
              }
            >
              <XAxis dataKey="date" hide />
              <YAxis
                domain={[0, 100]}
                tickLine={false}
                axisLine={false}
                width={calm ? 32 : 36}
                tickCount={5}
                className="text-[10px] text-muted-foreground/80"
              />
              <ReferenceLine
                y={70}
                stroke="var(--captain-crimson)"
                strokeDasharray="3 5"
                strokeOpacity={refOpacity}
              />
              <ReferenceLine
                y={30}
                stroke="var(--captain-positive)"
                strokeDasharray="3 5"
                strokeOpacity={refOpacity}
              />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Line
                type="monotone"
                dataKey="rsi14"
                stroke="var(--color-rsi14)"
                strokeWidth={rsiStrokeWidth}
                strokeOpacity={calm ? 0.88 : 1}
                dot={false}
                connectNulls
              />
            </LineChart>
          </ChartContainer>
        </div>
      ) : null}
      {hasMacd ? (
        <div className={cn(calm && "captain-indicator-chart-block")}>
          <p className={labelClass}>MACD (12, 26, 9)</p>
          <ChartContainer config={config} className={cn(chartHeight, "w-full")}>
            <LineChart
              data={series}
              margin={
                calm
                  ? { left: 4, right: 12, top: 8, bottom: 4 }
                  : { left: 0, right: 8, top: 4 }
              }
            >
              <XAxis dataKey="date" hide />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={calm ? 40 : 44}
                className="text-[10px] text-muted-foreground/80"
              />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Line
                type="monotone"
                dataKey="macd"
                stroke="var(--color-macd)"
                strokeWidth={macdStrokeWidth}
                strokeOpacity={calm ? 0.9 : 1}
                dot={false}
                connectNulls
              />
              <Line
                type="monotone"
                dataKey="macdSignal"
                stroke="var(--color-macdSignal)"
                strokeWidth={signalStrokeWidth}
                strokeOpacity={calm ? 0.75 : 1}
                strokeDasharray={calm ? "5 4" : "4 3"}
                dot={false}
                connectNulls
              />
            </LineChart>
          </ChartContainer>
        </div>
      ) : null}
    </div>
  );
}
