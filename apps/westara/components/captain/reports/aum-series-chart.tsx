"use client";

import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";

import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useIsMobile } from "@/hooks/use-mobile";
import { useReportsCopy } from "@/hooks/use-reports-copy";
import { formatCashTreasuryLabel } from "@/lib/captain/bridge/treasury-shared";
import { CHART_CAPTAIN_GOLD } from "@/lib/captain/core/chart-colors-shared";
import { formatEurAxisTick } from "@/lib/captain/core/formatters";
import {
  CAPTAIN_FILTER_CHIP_ACTIVE_CLASS,
  CAPTAIN_FILTER_CHIP_IDLE_CLASS,
} from "@/lib/captain/core/ui-classes-shared";
import type { YearEndChartPoint } from "@/lib/captain/reports/aum-report-shared";
import { REPORTS_CHART_SHELL_CLASS } from "@/lib/captain/reports/reports-ui-shared";
import { cn } from "@/lib/utils";

type AumSeriesChartProps = {
  yearEndSeries: YearEndChartPoint[];
  /** Portfolio base — cash series amounts are in this currency. */
  baseCurrency?: string;
};

export function AumSeriesChart({
  yearEndSeries,
  baseCurrency = "EUR",
}: AumSeriesChartProps) {
  const { money } = useFormatBaseMoney();
  const copy = useReportsCopy();
  const isMobile = useIsMobile();
  const cashSeriesLabel = formatCashTreasuryLabel(
    [baseCurrency],
    copy.charts.aum.series.cashEur,
  );

  const yearEndTotalConfig = useMemo(
    () =>
      ({
        totalAum: {
          label: copy.charts.aum.series.totalAum,
          ...CHART_CAPTAIN_GOLD,
        },
      }) satisfies ChartConfig,
    [copy.charts.aum.series.totalAum],
  );

  const yearEndBreakdownConfig = useMemo(
    () =>
      ({
        stocksEur: {
          label: copy.charts.aum.series.stocksEur,
          theme: {
            light: "hsl(217 91% 58%)",
            dark: "hsl(217 78% 62%)",
          },
        },
        btcEur: {
          label: copy.charts.aum.series.btcEur,
          ...CHART_CAPTAIN_GOLD,
        },
        cashEur: {
          label: cashSeriesLabel,
          theme: {
            light: "hsl(215 16% 52%)",
            dark: "hsl(215 14% 58%)",
          },
        },
        taxRefundEur: {
          label: copy.charts.aum.series.taxRefundEur,
          theme: {
            light: "hsl(172 55% 42%)",
            dark: "hsl(172 48% 48%)",
          },
        },
      }) satisfies ChartConfig,
    [cashSeriesLabel, copy.charts.aum.series],
  );

  const yearEndHasBreakdown = useMemo(
    () =>
      yearEndSeries.some(
        (p) =>
          p.stocksEur != null ||
          p.btcEur != null ||
          p.cashEur != null ||
          p.taxRefundEur != null,
      ),
    [yearEndSeries],
  );

  const [yearEndView, setYearEndView] = useState<"total" | "breakdown">(
    yearEndHasBreakdown ? "breakdown" : "total",
  );

  const yearEndBreakdownData = useMemo(
    () =>
      yearEndSeries.map((point) => ({
        year: point.year,
        stocksEur: point.stocksEur ?? 0,
        btcEur: point.btcEur ?? 0,
        cashEur: point.cashEur ?? 0,
        taxRefundEur: point.taxRefundEur ?? 0,
        totalAum: point.totalAum,
      })),
    [yearEndSeries],
  );

  return (
    <div className={REPORTS_CHART_SHELL_CLASS}>
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-[family-name:var(--font-captain-display)] text-sm font-semibold tracking-tight">
            {copy.charts.aum.title}
          </p>
          <p className="text-xs text-muted-foreground">
            {copy.charts.aum.subtitle}
          </p>
        </div>
        {yearEndHasBreakdown ? (
          <div
            className="inline-flex rounded-lg border border-border/60 bg-muted/20 p-0.5"
            role="tablist"
            aria-label={copy.charts.aum.viewAria}
          >
            {(["total", "breakdown"] as const).map((view) => (
              <button
                key={view}
                type="button"
                role="tab"
                aria-selected={yearEndView === view}
                onClick={() => setYearEndView(view)}
                className={cn(
                  "rounded-md px-2.5 py-1 font-mono text-sm font-semibold capitalize transition-colors md:text-xs",
                  yearEndView === view
                    ? CAPTAIN_FILTER_CHIP_ACTIVE_CLASS
                    : CAPTAIN_FILTER_CHIP_IDLE_CLASS,
                )}
              >
                {copy.charts.aum.views[view]}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {yearEndSeries.length < 2 ? (
        <p className="flex h-[220px] items-center justify-center text-sm text-muted-foreground">
          {copy.charts.aum.empty}
        </p>
      ) : yearEndView === "breakdown" && yearEndHasBreakdown ? (
        <ChartContainer
          config={yearEndBreakdownConfig}
          className="h-[240px] w-full"
        >
          <AreaChart
            data={yearEndBreakdownData}
            margin={{ left: 0, right: 8, top: 8, bottom: 0 }}
          >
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
                  formatter={(value) => money(Number(value))}
                />
              }
            />
            <ChartLegend content={<ChartLegendContent />} />
            <Area
              type="monotone"
              dataKey="stocksEur"
              stackId="breakdown"
              stroke="var(--color-stocksEur)"
              fill="var(--color-stocksEur)"
              fillOpacity={0.55}
              strokeWidth={1}
            />
            <Area
              type="monotone"
              dataKey="btcEur"
              stackId="breakdown"
              stroke="var(--color-btcEur)"
              fill="var(--color-btcEur)"
              fillOpacity={0.55}
              strokeWidth={1}
            />
            <Area
              type="monotone"
              dataKey="cashEur"
              stackId="breakdown"
              stroke="var(--color-cashEur)"
              fill="var(--color-cashEur)"
              fillOpacity={0.55}
              strokeWidth={1}
            />
            <Area
              type="monotone"
              dataKey="taxRefundEur"
              stackId="breakdown"
              stroke="var(--color-taxRefundEur)"
              fill="var(--color-taxRefundEur)"
              fillOpacity={0.55}
              strokeWidth={1}
            />
          </AreaChart>
        </ChartContainer>
      ) : (
        <ChartContainer
          config={yearEndTotalConfig}
          className="h-[220px] w-full"
        >
          <AreaChart
            data={yearEndSeries}
            margin={{ left: 0, right: 8, top: 8, bottom: 0 }}
          >
            <defs>
              <linearGradient id="yearEndFill" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor="var(--color-totalAum)"
                  stopOpacity={0.35}
                />
                <stop
                  offset="100%"
                  stopColor="var(--color-totalAum)"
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
                  formatter={(value) => money(Number(value))}
                />
              }
            />
            <Area
              type="monotone"
              dataKey="totalAum"
              stroke="var(--color-totalAum)"
              fill="url(#yearEndFill)"
              strokeWidth={2}
              dot={{ r: 3, fill: "var(--color-totalAum)" }}
            />
          </AreaChart>
        </ChartContainer>
      )}
    </div>
  );
}
