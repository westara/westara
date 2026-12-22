"use client";

import { type ReactNode, useCallback, useId, useMemo } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";

import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { CHART_CAPTAIN_GOLD } from "@/lib/captain/core/chart-colors-shared";
import {
  formatDate,
  formatDateDayMonth,
  formatMoney,
  formatMoneyChartAxis,
} from "@/lib/captain/core/formatters";
import {
  type CashBalancePoint,
  ensureCashBalanceChartPoints,
} from "@/lib/captain/fleet/fleet-cash-balance-history-shared";

type CashBalanceHistoryChartProps = {
  points: CashBalancePoint[];
  currency: string;
  balanceLabel: string;
  loading?: boolean;
  /** Chart plot height. The fleet sheet is taller than the Konto hub. */
  chartClassName?: string;
  empty?: ReactNode;
};

/**
 * Gold step of a cash saldo. Shared by the Finanzwerte sheet and the Konto hub
 * so both draw the same 90-day book.
 */
export function CashBalanceHistoryChart({
  points,
  currency,
  balanceLabel,
  loading = false,
  chartClassName = "h-[17.5rem] w-full md:h-[20rem]",
  empty = null,
}: CashBalanceHistoryChartProps) {
  const formatLocale = useFormatLocale();
  const chartCurrency = currency.trim().toUpperCase() || "EUR";
  const balanceFillId = `cash-balance-${useId().replace(/:/g, "")}`;
  const chartData = useMemo(
    () => ensureCashBalanceChartPoints(points),
    [points],
  );

  const formatBalanceAxis = useCallback(
    (value: number) => formatMoneyChartAxis(value, chartCurrency, formatLocale),
    [chartCurrency, formatLocale],
  );
  const formatBalanceTooltip = useCallback(
    (value: unknown) =>
      formatMoney(Number(value), chartCurrency, true, formatLocale),
    [chartCurrency, formatLocale],
  );

  const balanceChartConfig = {
    balance: {
      label: balanceLabel,
      ...CHART_CAPTAIN_GOLD,
    },
  } satisfies ChartConfig;

  const hasChart = chartData.length > 0;

  return (
    <div className="captain-preview-card captain-preview-card--calm captain-position-chart overflow-hidden p-4 md:p-6">
      {loading ? (
        <Skeleton className={chartClassName} />
      ) : !hasChart ? (
        empty
      ) : (
        <ChartContainer config={balanceChartConfig} className={chartClassName}>
          <AreaChart
            data={chartData}
            margin={{ left: 4, right: 16, top: 16, bottom: 4 }}
          >
            <defs>
              <linearGradient id={balanceFillId} x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor="var(--color-balance)"
                  stopOpacity={0.28}
                />
                <stop
                  offset="85%"
                  stopColor="var(--color-balance)"
                  stopOpacity={0.04}
                />
                <stop
                  offset="100%"
                  stopColor="var(--color-balance)"
                  stopOpacity={0}
                />
              </linearGradient>
            </defs>
            <CartesianGrid
              vertical={false}
              strokeDasharray="3 3"
              className="stroke-border/25"
            />
            <XAxis
              dataKey="date"
              tickLine={false}
              axisLine={false}
              tickMargin={10}
              minTickGap={28}
              tickFormatter={(value) =>
                formatDateDayMonth(String(value), formatLocale)
              }
              className="captain-type-meta text-muted-foreground"
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={56}
              tickFormatter={(value) => formatBalanceAxis(Number(value))}
              className="captain-type-meta text-muted-foreground"
            />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  labelFormatter={(label) =>
                    formatDate(String(label), formatLocale)
                  }
                  formatter={(value) => formatBalanceTooltip(value)}
                />
              }
            />
            <Area
              type="stepAfter"
              dataKey="balance"
              stroke="var(--color-balance)"
              strokeWidth={2.25}
              fill={`url(#${balanceFillId})`}
              dot={false}
              isAnimationActive={false}
              activeDot={{
                r: 4,
                fill: "var(--color-balance)",
                stroke: "var(--background)",
                strokeWidth: 2,
              }}
            />
          </AreaChart>
        </ChartContainer>
      )}
    </div>
  );
}
