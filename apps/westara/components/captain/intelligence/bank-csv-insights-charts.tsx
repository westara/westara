"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import type { IntelligenceChartPoint } from "@/lib/captain/ai/ai-intelligence-shared";
import {
  CHART_CAPTAIN_GOLD,
  CHART_CASH,
  CHART_ETF,
  CHART_EU_EQUITY,
  CHART_OTHER,
  CHART_US_EQUITY,
} from "@/lib/captain/core/chart-colors-shared";
import { formatEur } from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

const PIE_COLORS = [
  CHART_CAPTAIN_GOLD,
  CHART_US_EQUITY,
  CHART_EU_EQUITY,
  CHART_ETF,
  CHART_CASH,
  CHART_OTHER,
];

type PiePoint = { label: string; value: number };
type WaterfallPoint = { label: string; value: number; secondary?: number };

type BankCsvInsightsChartsProps = {
  pieData: PiePoint[] | null;
  trendChart: IntelligenceChartPoint[];
  waterfallData: WaterfallPoint[];
  chartConfig: ChartConfig;
  formatLocale: string;
  inModal: boolean;
  categoryBreakdownTitle: string;
  trendTitle: string;
  categoryWaterfall: string;
};

/** Recharts lives in this module so the CSV insights panel can load it on demand. */
export function BankCsvInsightsCharts({
  pieData,
  trendChart,
  waterfallData,
  chartConfig,
  formatLocale,
  inModal,
  categoryBreakdownTitle,
  trendTitle,
  categoryWaterfall,
}: BankCsvInsightsChartsProps) {
  const pie = pieData ?? [];
  return (
    <>
      {pie.length > 0 || trendChart.length > 0 ? (
        <div
          className={cn(
            "grid gap-4",
            inModal ? "grid-cols-1" : "lg:grid-cols-2",
          )}
        >
          {pie.length > 0 ? (
            <div className="space-y-2">
              <p className="captain-type-label text-muted-foreground">
                {categoryBreakdownTitle}
              </p>
              <ChartContainer
                config={Object.fromEntries(
                  pie.map((_, i) => [
                    `cat-${i}`,
                    PIE_COLORS[i % PIE_COLORS.length],
                  ]),
                )}
                className="mx-auto h-44 w-full max-w-[220px]"
              >
                <PieChart>
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        hideLabel
                        formatter={(value, name) =>
                          `${String(name)} ${formatEur(Number(value), true, formatLocale)}`
                        }
                      />
                    }
                  />
                  <Pie
                    data={pie}
                    dataKey="value"
                    nameKey="label"
                    innerRadius={40}
                    outerRadius={70}
                    strokeWidth={1}
                    stroke="var(--background)"
                  >
                    {pie.map((entry, i) => (
                      <Cell key={entry.label} fill={`var(--color-cat-${i})`} />
                    ))}
                  </Pie>
                </PieChart>
              </ChartContainer>
            </div>
          ) : null}
          {trendChart.length > 0 ? (
            <div className="space-y-2">
              <p className="captain-type-label text-muted-foreground">
                {trendTitle}
              </p>
              <ChartContainer config={chartConfig} className="h-44 w-full">
                <LineChart data={trendChart}>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis dataKey="label" tick={{ fontSize: 9 }} />
                  <YAxis
                    tickFormatter={(v) => formatEur(v, false, formatLocale)}
                    width={44}
                  />
                  <ChartTooltip
                    content={
                      <ChartTooltipContent
                        formatter={(value) =>
                          formatEur(Number(value), true, formatLocale)
                        }
                      />
                    }
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke="var(--color-value)"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ChartContainer>
            </div>
          ) : null}
        </div>
      ) : null}
      {waterfallData.length > 0 ? (
        <div className="space-y-2">
          <p className="captain-type-label text-muted-foreground">
            {categoryWaterfall}
          </p>
          <ChartContainer config={chartConfig} className="h-40 w-full">
            <BarChart data={waterfallData}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="label" tick={{ fontSize: 9 }} />
              <YAxis
                tickFormatter={(v) => formatEur(v, false, formatLocale)}
                width={44}
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    formatter={(value, name) => {
                      const key = String(name);
                      const rawLabel = chartConfig[key]?.label;
                      const label =
                        typeof rawLabel === "string" ? rawLabel : key;
                      return `${label} ${formatEur(Number(value), true, formatLocale)}`;
                    }}
                  />
                }
              />
              <Bar dataKey="value" fill="var(--color-value)" radius={4} />
              <Bar
                dataKey="secondary"
                fill="var(--color-secondary)"
                radius={4}
                opacity={0.35}
              />
            </BarChart>
          </ChartContainer>
        </div>
      ) : null}
    </>
  );
}
