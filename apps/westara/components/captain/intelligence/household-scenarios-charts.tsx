"use client";

import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  XAxis,
  YAxis,
} from "recharts";
import { ProfileSubsectionLabel } from "@/components/captain/profile-section-card";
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
} from "@/lib/captain/core/chart-colors-shared";

type HouseholdScenarioChartsProps = {
  categoryChart: IntelligenceChartPoint[];
  trendChart: IntelligenceChartPoint[];
  categoryChartTitle: string;
  trendChartTitle: string;
  chartActual: string;
  chartPlanned: string;
  money: (value: number) => string;
};

/** Recharts lives in this module so the scenario panel can load it on demand. */
export function HouseholdScenarioCharts({
  categoryChart,
  trendChart,
  categoryChartTitle,
  trendChartTitle,
  chartActual,
  chartPlanned,
  money,
}: HouseholdScenarioChartsProps) {
  const config = useMemo(
    () =>
      ({
        value: { label: chartActual, ...CHART_CAPTAIN_GOLD },
        secondary: { label: chartPlanned, ...CHART_CASH },
      }) satisfies ChartConfig,
    [chartActual, chartPlanned],
  );

  const tooltip = (value: unknown, name: unknown) => {
    const label = name === "secondary" ? chartPlanned : chartActual;
    return `${label} ${money(Number(value))}`;
  };

  return (
    <>
      {categoryChart.length > 0 ? (
        <div className="space-y-2">
          <ProfileSubsectionLabel>{categoryChartTitle}</ProfileSubsectionLabel>
          <ChartContainer config={config} className="h-44 w-full">
            <BarChart data={categoryChart.slice(0, 6)}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="label" tick={{ fontSize: 10 }} />
              <YAxis tickFormatter={(v) => money(v)} width={52} />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    formatter={(value, name) => tooltip(value, name)}
                  />
                }
              />
              <Bar dataKey="value" fill="var(--color-value)" radius={4} />
              <Bar
                dataKey="secondary"
                fill="var(--color-secondary)"
                radius={4}
              />
            </BarChart>
          </ChartContainer>
        </div>
      ) : null}
      {trendChart.length > 0 ? (
        <div className="space-y-2">
          <ProfileSubsectionLabel>{trendChartTitle}</ProfileSubsectionLabel>
          <ChartContainer config={config} className="h-40 w-full">
            <LineChart data={trendChart}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="label" tick={{ fontSize: 10 }} />
              <YAxis tickFormatter={(v) => money(v)} width={52} />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    formatter={(value, name) => tooltip(value, name)}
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
              <Line
                type="monotone"
                dataKey="secondary"
                stroke="var(--color-secondary)"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                dot={false}
              />
            </LineChart>
          </ChartContainer>
        </div>
      ) : null}
    </>
  );
}
