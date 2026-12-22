"use client";

import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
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
import type { LoanYearRow } from "@/lib/captain/calculators/loan-shared";
import {
  CHART_CAPTAIN_GOLD,
  CHART_OTHER,
} from "@/lib/captain/core/chart-colors-shared";
import { formatEurAxisTick } from "@/lib/captain/core/formatters";
import { REPORTS_CHART_SHELL_CLASS } from "@/lib/captain/reports/reports-ui-shared";

type LoanYearChartProps = {
  rows: readonly LoanYearRow[];
  title: string;
  /** How to read the chart, behind an ⓘ beside the title. */
  help?: CalculatorHelp | null;
  interestLabel: string;
  repaymentLabel: string;
  yearLabel: string;
  /** Year the fixed rate ends; drawn as a quiet hairline. */
  markYear?: number | null;
  /** Screen-reader summary of the chart. */
  ariaLabel: string;
};

/** Repayment (gold) under interest (neutral), one bar per loan year. */
export function LoanYearChart({
  rows,
  title,
  help = null,
  interestLabel,
  repaymentLabel,
  yearLabel,
  markYear = null,
  ariaLabel,
}: LoanYearChartProps) {
  const isMobile = useIsMobile();
  const config = useMemo(
    () =>
      ({
        repayment: { label: repaymentLabel, ...CHART_CAPTAIN_GOLD },
        interest: { label: interestLabel, ...CHART_OTHER },
      }) satisfies ChartConfig,
    [repaymentLabel, interestLabel],
  );

  return (
    <figure className="min-w-0 space-y-3" data-testid="loan-chart">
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
          <BarChart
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
            <ChartTooltip
              cursor={{ fill: "var(--muted)", opacity: 0.4 }}
              allowEscapeViewBox={isMobile ? { x: false, y: false } : undefined}
              content={
                <LoanYearTooltip
                  yearLabel={yearLabel}
                  interestLabel={interestLabel}
                  repaymentLabel={repaymentLabel}
                />
              }
            />
            <ChartLegend content={<ChartLegendContent />} />
            <Bar
              dataKey="repayment"
              stackId="paid"
              fill="var(--color-repayment)"
              isAnimationActive={false}
            />
            <Bar
              dataKey="interest"
              stackId="paid"
              fill="var(--color-interest)"
              radius={[3, 3, 0, 0]}
              isAnimationActive={false}
            />
            {markYear != null && rows.some((row) => row.year === markYear) ? (
              <ReferenceLine
                x={markYear}
                stroke="var(--foreground)"
                strokeOpacity={0.6}
                strokeWidth={1.5}
                strokeDasharray="4 4"
                ifOverflow="extendDomain"
              />
            ) : null}
          </BarChart>
        </ChartContainer>
      </div>
    </figure>
  );
}

type LoanYearTooltipProps = {
  yearLabel: string;
  interestLabel: string;
  repaymentLabel: string;
  /** Injected by Recharts. */
  active?: boolean;
  payload?: readonly { payload?: LoanYearRow }[];
};

function LoanYearTooltip({
  yearLabel,
  interestLabel,
  repaymentLabel,
  active,
  payload,
}: LoanYearTooltipProps) {
  const { money } = useFormatBaseMoney();
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  const lines = [
    { key: "repayment", label: repaymentLabel, value: money(row.repayment) },
    { key: "interest", label: interestLabel, value: money(row.interest) },
  ];
  return (
    <div className="grid min-w-[11rem] gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 text-xs shadow-xl">
      <p className="font-medium">
        {yearLabel} {row.year}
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
