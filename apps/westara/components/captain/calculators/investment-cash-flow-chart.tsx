"use client";

import { useMemo } from "react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";
import {
  type CalculatorHelp,
  CalculatorInfoTip,
} from "@/components/captain/calculators/calculator-info-tip";
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
} from "@/components/ui/chart";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useIsMobile } from "@/hooks/use-mobile";
import type { InvestmentYearRow } from "@/lib/captain/calculators/investment-shared";
import {
  CHART_AVG_COST,
  CHART_CAPTAIN_GOLD,
} from "@/lib/captain/core/chart-colors-shared";
import { formatEurAxisTick } from "@/lib/captain/core/formatters";
import { REPORTS_CHART_SHELL_CLASS } from "@/lib/captain/reports/reports-ui-shared";

type InvestmentCashFlowChartProps = {
  rows: readonly InvestmentYearRow[];
  title: string;
  /** How to read the chart, behind an ⓘ beside the title. */
  help?: CalculatorHelp | null;
  netLabel: string;
  cumulativeLabel: string;
  yearLabel: string;
  startLabel: string;
  /** Screen-reader summary of the chart. */
  ariaLabel: string;
};

/**
 * Net per year as bars (gold, crimson below zero) and the running total as a
 * line, so the payback year is where the line crosses zero.
 */
export function InvestmentCashFlowChart({
  rows,
  title,
  help = null,
  netLabel,
  cumulativeLabel,
  yearLabel,
  startLabel,
  ariaLabel,
}: InvestmentCashFlowChartProps) {
  const isMobile = useIsMobile();
  const config = useMemo(
    () =>
      ({
        net: { label: netLabel, ...CHART_CAPTAIN_GOLD },
        cumulative: { label: cumulativeLabel, ...CHART_AVG_COST },
      }) satisfies ChartConfig,
    [netLabel, cumulativeLabel],
  );

  return (
    <figure className="min-w-0 space-y-3" data-testid="investment-chart">
      {/* Title above the frame, like the tables below it. */}
      <div className="flex min-h-5 items-center justify-between gap-2">
        <figcaption className="bridge-section-label">{title}</figcaption>
        {help ? <CalculatorInfoTip help={help} /> : null}
      </div>
      <div className={REPORTS_CHART_SHELL_CLASS}>
        <p className="sr-only">{ariaLabel}</p>
        <ChartContainer
          config={config}
          className="h-[14rem] w-full md:h-[18rem]"
          aria-hidden
        >
          <ComposedChart
            data={[...rows]}
            margin={{ left: 4, right: 12, top: 8, bottom: 4 }}
          >
            <CartesianGrid
              vertical={false}
              strokeDasharray="3 3"
              className="stroke-border/30"
            />
            <XAxis
              dataKey="year"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              minTickGap={16}
              className="captain-type-meta text-muted-foreground"
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={44}
              tickFormatter={(value) => formatEurAxisTick(Number(value))}
              className="captain-type-meta text-muted-foreground"
            />
            <ReferenceLine y={0} className="stroke-border" />
            <ChartTooltip
              cursor={{ fill: "var(--muted)", opacity: 0.4 }}
              allowEscapeViewBox={isMobile ? { x: false, y: false } : undefined}
              content={
                <CashFlowTooltip
                  yearLabel={yearLabel}
                  startLabel={startLabel}
                  netLabel={netLabel}
                  cumulativeLabel={cumulativeLabel}
                />
              }
            />
            <ChartLegend content={<ChartLegendContent />} />
            <Bar
              dataKey="net"
              fill="var(--color-net)"
              isAnimationActive={false}
            >
              {rows.map((row) => (
                <Cell
                  key={row.year}
                  fill={
                    row.net < 0 ? "var(--captain-crimson)" : "var(--color-net)"
                  }
                />
              ))}
            </Bar>
            <Line
              type="monotone"
              dataKey="cumulative"
              stroke="var(--color-cumulative)"
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
              activeDot={{
                r: 4,
                fill: "var(--color-cumulative)",
                stroke: "var(--background)",
                strokeWidth: 2,
              }}
            />
          </ComposedChart>
        </ChartContainer>
      </div>
    </figure>
  );
}

type CashFlowTooltipProps = {
  yearLabel: string;
  startLabel: string;
  netLabel: string;
  cumulativeLabel: string;
  /** Injected by Recharts. */
  active?: boolean;
  payload?: readonly { payload?: InvestmentYearRow }[];
};

function CashFlowTooltip({
  yearLabel,
  startLabel,
  netLabel,
  cumulativeLabel,
  active,
  payload,
}: CashFlowTooltipProps) {
  const { signed } = useFormatBaseMoney();
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  const lines = [
    { key: "net", label: netLabel, value: signed(row.net) },
    {
      key: "cumulative",
      label: cumulativeLabel,
      value: signed(row.cumulative),
    },
  ];
  return (
    <div className="grid min-w-[11rem] gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <p className="font-medium">
        {row.year === 0 ? startLabel : `${yearLabel} ${row.year}`}
      </p>
      {lines.map((line) => (
        <div key={line.key} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span
              aria-hidden
              className="size-2.5 shrink-0 rounded-[2px]"
              style={{ backgroundColor: `var(--color-${line.key})` }}
            />
            {line.label}
          </span>
          <span className="font-mono tabular-nums text-foreground">
            {line.value}
          </span>
        </div>
      ))}
    </div>
  );
}
