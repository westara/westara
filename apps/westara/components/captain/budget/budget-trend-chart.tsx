"use client";

import { ChevronDown } from "lucide-react";
import { useMemo, useState, useSyncExternalStore } from "react";
import {
  Area,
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
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import {
  BUDGET_ACTUALS_TREND_OPEN_DEFAULT,
  readBudgetActualsTrendOpen,
  subscribeBudgetActualsTrendOpen,
  writeBudgetActualsTrendOpen,
} from "@/lib/captain/budget/budget-actuals-chart-fold-shared";
import {
  BUDGET_ACTUALS_TREND_PLAN_DEFAULT,
  BUDGET_ACTUALS_TREND_SHAPE_DEFAULT,
  BUDGET_ACTUALS_TREND_SHAPES,
  type BudgetActualsTrendShape,
  budgetTrendBarColumnPx,
  readBudgetActualsTrendPlan,
  readBudgetActualsTrendShape,
  subscribeBudgetActualsTrendPlan,
  subscribeBudgetActualsTrendShape,
  writeBudgetActualsTrendPlan,
  writeBudgetActualsTrendShape,
} from "@/lib/captain/budget/budget-actuals-trend-view-shared";
import type { BudgetTrendPoint } from "@/lib/captain/budget/budget-shared";
import { CHART_CAPTAIN_GOLD } from "@/lib/captain/core/chart-colors-shared";
import { formatEurAxisTick } from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

type ChartSeriesPoint = BudgetTrendPoint & {
  expensePlanned: number;
  expenseActual: number;
  netPlanned: number;
  netActual: number;
};

type BudgetTrendChartProps = {
  series: BudgetTrendPoint[];
  year: number;
  /** Highlight the month selected in the spend filters. */
  activeMonth?: number;
  /**
   * Render nothing while folded. Spend opens the chart from its month strip,
   * so the folded title would be a second control.
   */
  hideWhenFolded?: boolean;
};

/** Month column width from the plot. Income and spend share one column. */
function useBudgetTrendBarColumn(monthCount: number) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const column = useSyncExternalStore(
    (onStoreChange) => {
      if (host == null || typeof ResizeObserver === "undefined") {
        return () => {};
      }
      const observer = new ResizeObserver(onStoreChange);
      observer.observe(host);
      return () => observer.disconnect();
    },
    () => budgetTrendBarColumnPx(host?.clientWidth ?? 0, monthCount),
    () => budgetTrendBarColumnPx(0, monthCount),
  );
  return [column, setHost] as const;
}

function negateExpense(amount: number): number {
  if (amount === 0) return 0;
  return -Math.abs(amount);
}

const TREND_TOOLTIP_ORDER = [
  "netActual",
  "netPlanned",
  "incomeActual",
  "expenseActual",
  "incomePlanned",
  "expensePlanned",
] as const;

function trendTooltipRank(key: string): number {
  const index = TREND_TOOLTIP_ORDER.indexOf(
    key as (typeof TREND_TOOLTIP_ORDER)[number],
  );
  return index === -1 ? TREND_TOOLTIP_ORDER.length : index;
}

function FlowLegendItem({
  label,
  shape,
  showPlan,
  actualSwatch,
  plannedSwatch,
}: {
  label: string;
  shape: BudgetActualsTrendShape;
  showPlan: boolean;
  actualSwatch: string;
  plannedSwatch: string;
}) {
  const actualMark =
    shape === "bars"
      ? "budget-trend-chart__legend-preview budget-trend-chart__legend-preview--bar"
      : "budget-trend-chart__legend-preview budget-trend-chart__legend-preview--solid";
  const planMark =
    shape === "bars"
      ? "budget-trend-chart__legend-preview budget-trend-chart__legend-preview--tick"
      : "budget-trend-chart__legend-preview budget-trend-chart__legend-preview--dashed";
  return (
    <li className="budget-trend-chart__legend-item">
      <span className={cn(actualMark, actualSwatch)} aria-hidden />
      {showPlan ? (
        <span className={cn(planMark, plannedSwatch)} aria-hidden />
      ) : null}
      {label}
    </li>
  );
}

function TrendFoldTitle({
  title,
  open,
  hint,
  onToggle,
}: {
  title: string;
  open: boolean;
  hint: string;
  onToggle: () => void;
}) {
  return (
    <h2 id="budget-trend-heading" className="budget-trend-chart__fold-heading">
      <button
        type="button"
        className="budget-trend-chart__fold captain-focus-ring"
        aria-expanded={open}
        title={hint}
        onClick={onToggle}
      >
        <span className="budget-trend-chart__title">{title}</span>
        <ChevronDown
          aria-hidden
          className={cn(
            "budget-trend-chart__fold-chevron",
            !open && "budget-trend-chart__fold-chevron--closed",
          )}
        />
      </button>
    </h2>
  );
}

function activeFlowCells(
  series: ChartSeriesPoint[],
  activeMonth: number | undefined,
) {
  return series.map((point) => {
    const active = activeMonth != null && point.month === activeMonth;
    return (
      <Cell
        key={`${point.year}-${point.month}`}
        fillOpacity={activeMonth == null || active ? 1 : 0.82}
      />
    );
  });
}

/** Viewed month only. Same blue as the leftover line. */
function NetDot({
  cx,
  cy,
  payload,
  activeMonth,
}: {
  cx?: number;
  cy?: number;
  payload?: ChartSeriesPoint;
  activeMonth?: number;
}) {
  if (cx == null || cy == null || !payload) return null;
  const active = activeMonth != null && payload.month === activeMonth;
  if (!active) return null;
  return (
    <circle
      cx={cx}
      cy={cy}
      r={5.5}
      fill="var(--color-netActual)"
      stroke="var(--background)"
      strokeWidth={2}
    />
  );
}

function TrendMonthTick({
  x = 0,
  y = 0,
  payload,
  activeLabel,
}: {
  x?: number | string;
  y?: number | string;
  payload?: { value?: unknown };
  activeLabel: string | null;
}) {
  const label = payload?.value == null ? "" : String(payload.value);
  const active = activeLabel != null && label === activeLabel;
  return (
    <text
      x={x}
      y={y}
      dy={14}
      textAnchor="middle"
      fill={active ? "var(--foreground)" : "var(--muted-foreground)"}
      fontSize={12}
      fontWeight={active ? 600 : 400}
    >
      {label}
    </text>
  );
}

export function BudgetTrendChart({
  series,
  year,
  activeMonth,
  hideWhenFolded = false,
}: BudgetTrendChartProps) {
  const budgetCopy = useBudgetCopy();
  const { money, expenseActual } = useFormatBaseMoney();
  const trend = budgetCopy.trendChart;
  const [barColumn, setTrendPlotHost] = useBudgetTrendBarColumn(series.length);
  const shape = useSyncExternalStore(
    subscribeBudgetActualsTrendShape,
    readBudgetActualsTrendShape,
    () => BUDGET_ACTUALS_TREND_SHAPE_DEFAULT,
  );
  const showPlan = useSyncExternalStore(
    subscribeBudgetActualsTrendPlan,
    readBudgetActualsTrendPlan,
    () => BUDGET_ACTUALS_TREND_PLAN_DEFAULT,
  );
  const trendOpen = useSyncExternalStore(
    subscribeBudgetActualsTrendOpen,
    readBudgetActualsTrendOpen,
    () => BUDGET_ACTUALS_TREND_OPEN_DEFAULT,
  );
  const chartConfig = useMemo(
    () =>
      ({
        // === Consistent Color System ===
        // Income (Einnahmen) - positive / above zero
        //   Actual: full gold, thick solid line (most prominent)
        //   Planned: muted gold, thin dashed
        incomeActual: {
          label: trend.incomeActual,
          ...CHART_CAPTAIN_GOLD,
        },
        incomePlanned: {
          label: trend.incomePlanned,
          theme: {
            light: "hsl(38 40% 60%)",
            dark: "hsl(43 50% 55%)",
          },
        },

        // Spending / Ausgaben - negative / below zero
        //   Actual: full crimson, thick solid line (most prominent)
        //   Planned: muted crimson, thin dashed
        expenseActual: {
          label: trend.spendingActual,
          theme: {
            light: "hsl(0 72% 52%)",
            dark: "hsl(0 80% 62%)",
          },
        },
        expensePlanned: {
          label: trend.spendingPlanned,
          theme: {
            light: "hsl(0 45% 58%)",
            dark: "hsl(0 50% 55%)",
          },
        },

        // Same blue as `.budget-trend-chart__swatch--net`.
        netPlanned: {
          label: trend.netPlanned,
          theme: {
            light: "hsl(210 45% 58%)",
            dark: "hsl(210 40% 68%)",
          },
        },
        netActual: {
          label: trend.netActual,
          theme: {
            light: "hsl(210 70% 50%)",
            dark: "hsl(210 65% 60%)",
          },
        },
      }) satisfies ChartConfig,
    [
      trend.incomeActual,
      trend.incomePlanned,
      trend.spendingActual,
      trend.spendingPlanned,
      trend.netPlanned,
      trend.netActual,
    ],
  );

  function formatTrendSeriesAmount(value: unknown, key: string): string {
    const num = Number(value);
    if (key === "expensePlanned" || key === "expenseActual") {
      return expenseActual(Math.abs(num));
    }
    return money(num);
  }
  const hasChart = series.length >= 2;
  const reducedMotion = usePrefersReducedMotion();
  const animate = !reducedMotion;
  const chartKey = `${shape}-${year}-${series.length}-${activeMonth ?? 0}`;
  const chartSeries = useMemo<ChartSeriesPoint[]>(
    () =>
      series.map((point) => {
        const expPlanned = negateExpense(point.planned);
        const expActual = negateExpense(point.actual);
        return {
          ...point,
          expensePlanned: expPlanned,
          expenseActual: expActual,
          netPlanned: point.incomePlanned + expPlanned,
          netActual: point.incomeActual + expActual,
        };
      }),
    [series],
  );
  const activeLabel =
    activeMonth == null
      ? null
      : (series.find((point) => point.month === activeMonth)?.label ?? null);
  const foldHint = trendOpen
    ? budgetCopy.categorySummary.hideTrend
    : budgetCopy.categorySummary.showTrend;

  if (!trendOpen) {
    if (hideWhenFolded) return null;
    return (
      <section
        className="budget-trend-chart budget-trend-chart--folded"
        aria-labelledby="budget-trend-heading"
        data-budget-trend-open="off"
      >
        <TrendFoldTitle
          title={trend.title(year)}
          open={false}
          hint={foldHint}
          onToggle={() => writeBudgetActualsTrendOpen(true)}
        />
      </section>
    );
  }

  return (
    <section
      className="budget-trend-chart"
      aria-labelledby="budget-trend-heading"
      data-budget-trend-open="on"
      data-budget-trend-shape={shape}
      data-budget-trend-plan={showPlan ? "on" : "off"}
    >
      <div
        className={cn(
          "budget-trend-chart__header",
          hasChart && "budget-trend-chart__header--chart",
        )}
      >
        <TrendFoldTitle
          title={trend.title(year)}
          open
          hint={foldHint}
          onToggle={() => writeBudgetActualsTrendOpen(false)}
        />
        <p className="budget-trend-chart__subtitle">
          {showPlan ? trend.subtitle : trend.subtitleActual}
        </p>
        {hasChart ? (
          <div className="budget-trend-chart__controls">
            <fieldset className="budget-trend-chart__shapes">
              <legend className="sr-only">{trend.shapeAria}</legend>
              <div className="budget-trend-chart__shapes-track">
                {BUDGET_ACTUALS_TREND_SHAPES.map((option) => {
                  const active = shape === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      className={cn(
                        "budget-trend-chart__chip captain-focus-ring",
                        active && "budget-trend-chart__chip--active",
                      )}
                      aria-pressed={active}
                      onClick={() => {
                        if (!active) writeBudgetActualsTrendShape(option);
                      }}
                    >
                      {option === "bars" ? trend.shapeBars : trend.shapeLines}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <button
              type="button"
              className={cn(
                "budget-trend-chart__chip budget-trend-chart__chip--plan captain-focus-ring",
                showPlan && "budget-trend-chart__chip--active",
              )}
              aria-pressed={showPlan}
              title={trend.planTitle}
              onClick={() => writeBudgetActualsTrendPlan(!showPlan)}
            >
              <span className="budget-trend-chart__plan-mark" aria-hidden />
              {trend.planLabel}
            </button>
          </div>
        ) : null}
        {hasChart ? (
          <ul
            className="budget-trend-chart__legend"
            aria-label={trend.legendAria}
          >
            <li className="budget-trend-chart__legend-item budget-trend-chart__legend-item--net">
              <span
                className="budget-trend-chart__legend-preview budget-trend-chart__legend-preview--solid budget-trend-chart__legend-preview--net budget-trend-chart__swatch--net"
                aria-hidden
              />
              {showPlan ? (
                <span
                  className="budget-trend-chart__legend-preview budget-trend-chart__legend-preview--dashed budget-trend-chart__swatch--net"
                  aria-hidden
                />
              ) : null}
              {trend.netLegend}
            </li>
            <FlowLegendItem
              label={trend.incomeLegend}
              shape={shape}
              showPlan={shape === "lines" && showPlan}
              actualSwatch="budget-trend-chart__swatch--income-actual"
              plannedSwatch="budget-trend-chart__swatch--income-planned"
            />
            <FlowLegendItem
              label={trend.spendingLegend}
              shape={shape}
              showPlan={shape === "lines" && showPlan}
              actualSwatch="budget-trend-chart__swatch--actual"
              plannedSwatch="budget-trend-chart__swatch--planned"
            />
          </ul>
        ) : null}
      </div>

      {!hasChart ? (
        <div className="budget-trend-chart__empty" role="status">
          <div className="budget-trend-chart__empty-bars" aria-hidden>
            <span />
            <span />
            <span />
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {trend.empty}
          </p>
        </div>
      ) : (
        <div
          ref={setTrendPlotHost}
          className="budget-trend-chart__canvas budget-trend-chart__canvas--animate"
        >
          <ChartContainer
            config={chartConfig}
            className="budget-trend-chart__plot h-[min(280px,42vw)] min-h-[220px] w-full sm:h-[260px]"
          >
            <ComposedChart
              key={chartKey}
              data={chartSeries}
              margin={{ left: 4, right: 12, top: 12, bottom: 4 }}
              barGap={shape === "bars" ? -barColumn : 4}
              barCategoryGap="18%"
            >
              <defs>
                <linearGradient
                  id="budgetTrendNetWash"
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="0%"
                    stopColor="var(--color-netActual)"
                    stopOpacity={0.08}
                  />
                  <stop
                    offset="100%"
                    stopColor="var(--color-netActual)"
                    stopOpacity={0.28}
                  />
                </linearGradient>
              </defs>
              <CartesianGrid
                vertical={false}
                strokeDasharray="4 6"
                className="stroke-border/30"
              />
              <ReferenceLine
                y={0}
                stroke="var(--border)"
                strokeOpacity={0.65}
                strokeWidth={1.5}
              />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                tick={(props) => (
                  <TrendMonthTick
                    x={props.x}
                    y={props.y}
                    payload={props.payload}
                    activeLabel={activeLabel}
                  />
                )}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={54}
                tick={{
                  fill: "var(--muted-foreground)",
                  fontSize: 12,
                }}
                tickFormatter={(v) => formatEurAxisTick(Number(v))}
              />
              <ChartTooltip
                cursor={{
                  stroke: "var(--border)",
                  strokeWidth: 1,
                  strokeDasharray: "4 4",
                }}
                content={(tooltipProps) => (
                  <ChartTooltipContent
                    active={tooltipProps.active}
                    label={tooltipProps.label}
                    payload={[...(tooltipProps.payload ?? [])].sort((a, b) => {
                      const keyOf = (item: {
                        dataKey?: unknown;
                        name?: unknown;
                      }) =>
                        item.dataKey != null && String(item.dataKey) !== ""
                          ? String(item.dataKey)
                          : String(item.name ?? "");
                      return (
                        trendTooltipRank(keyOf(a)) - trendTooltipRank(keyOf(b))
                      );
                    })}
                    labelFormatter={(_, payload) => {
                      const point = payload?.[0]?.payload as
                        | ChartSeriesPoint
                        | undefined;
                      return point ? `${point.label} ${point.year}` : undefined;
                    }}
                    formatter={(value, name) => {
                      const key = String(name);
                      const label =
                        chartConfig[key as keyof typeof chartConfig]?.label ??
                        key;
                      const amount = formatTrendSeriesAmount(value, key);
                      const isPlanned = key.toLowerCase().includes("planned");
                      const isNet = key === "netActual" || key === "netPlanned";
                      const isIncome = key.toLowerCase().includes("income");
                      const indicatorColor = isIncome
                        ? "var(--color-incomeActual)"
                        : isNet
                          ? "var(--color-netActual)"
                          : "var(--color-expenseActual)";
                      return (
                        <div className="flex min-w-[11rem] flex-1 items-center gap-2">
                          <span
                            className={[
                              "inline-block size-1.5 shrink-0 rounded-full",
                              isPlanned &&
                                "border border-dashed bg-transparent",
                              isNet && !isPlanned && "size-2",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            style={{
                              backgroundColor: isPlanned
                                ? "transparent"
                                : indicatorColor,
                              borderColor: isPlanned
                                ? indicatorColor
                                : undefined,
                            }}
                            aria-hidden
                          />
                          <span className="min-w-0 flex-1 text-muted-foreground">
                            {label}
                          </span>
                          <span className="shrink-0 font-mono font-medium tabular-nums text-foreground">
                            {amount}
                          </span>
                        </div>
                      );
                    }}
                  />
                )}
              />
              {shape === "lines" ? (
                <Area
                  type="monotone"
                  dataKey="netActual"
                  stroke="none"
                  fill="url(#budgetTrendNetWash)"
                  fillOpacity={1}
                  tooltipType="none"
                  isAnimationActive={animate}
                  animationDuration={700}
                  animationBegin={40}
                  animationEasing="ease-out"
                />
              ) : null}

              {shape === "lines" && showPlan ? (
                <Line
                  type="monotone"
                  dataKey="incomePlanned"
                  stroke="var(--color-incomePlanned)"
                  strokeWidth={1.25}
                  strokeDasharray="5 4"
                  strokeOpacity={0.4}
                  dot={false}
                  activeDot={false}
                  isAnimationActive={animate}
                  animationDuration={500}
                  animationBegin={120}
                  animationEasing="ease-out"
                />
              ) : null}
              {shape === "lines" && showPlan ? (
                <Line
                  type="monotone"
                  dataKey="expensePlanned"
                  stroke="var(--color-expensePlanned)"
                  strokeWidth={1.25}
                  strokeDasharray="5 4"
                  strokeOpacity={0.4}
                  dot={false}
                  activeDot={false}
                  isAnimationActive={animate}
                  animationDuration={500}
                  animationBegin={160}
                  animationEasing="ease-out"
                />
              ) : null}
              {shape === "lines" ? (
                <>
                  <Line
                    type="monotone"
                    dataKey="expenseActual"
                    stroke="var(--color-expenseActual)"
                    strokeWidth={1.75}
                    strokeOpacity={0.55}
                    dot={false}
                    activeDot={false}
                    isAnimationActive={animate}
                    animationDuration={700}
                    animationBegin={180}
                    animationEasing="ease-out"
                  />
                  <Line
                    type="monotone"
                    dataKey="incomeActual"
                    stroke="var(--color-incomeActual)"
                    strokeWidth={1.75}
                    strokeOpacity={0.7}
                    dot={false}
                    activeDot={false}
                    isAnimationActive={animate}
                    animationDuration={700}
                    animationBegin={220}
                    animationEasing="ease-out"
                  />
                  {showPlan ? (
                    <Line
                      type="monotone"
                      dataKey="netPlanned"
                      stroke="var(--color-netPlanned)"
                      strokeWidth={2}
                      strokeDasharray="5 4"
                      strokeOpacity={0.95}
                      dot={false}
                      activeDot={false}
                      isAnimationActive={animate}
                      animationDuration={500}
                      animationBegin={200}
                      animationEasing="ease-out"
                    />
                  ) : null}
                  <Line
                    type="monotone"
                    dataKey="netActual"
                    stroke="var(--color-netActual)"
                    strokeWidth={3}
                    strokeOpacity={1}
                    dot={(props) => (
                      <NetDot
                        cx={props.cx}
                        cy={props.cy}
                        payload={props.payload as ChartSeriesPoint}
                        activeMonth={activeMonth}
                      />
                    )}
                    activeDot={{
                      r: 5,
                      stroke: "var(--background)",
                      strokeWidth: 2,
                      fill: "var(--color-netActual)",
                    }}
                    isAnimationActive={animate}
                    animationDuration={700}
                    animationBegin={260}
                    animationEasing="ease-out"
                  />
                </>
              ) : null}

              {shape === "bars" ? (
                <>
                  {/* Opposite signs, no shared stack. A stack paints income as a cap on spend.
                      barGap is -barSize so the two series share one column. */}
                  <Bar
                    dataKey="incomeActual"
                    fill="var(--color-incomeActual)"
                    radius={[3, 3, 0, 0]}
                    barSize={barColumn}
                    isAnimationActive={animate}
                    animationDuration={900}
                    animationBegin={80}
                    animationEasing="ease-out"
                  >
                    {activeFlowCells(chartSeries, activeMonth)}
                  </Bar>
                  <Bar
                    dataKey="expenseActual"
                    fill="var(--color-expenseActual)"
                    radius={[0, 0, 3, 3]}
                    barSize={barColumn}
                    isAnimationActive={animate}
                    animationDuration={900}
                    animationBegin={120}
                    animationEasing="ease-out"
                  >
                    {activeFlowCells(chartSeries, activeMonth)}
                  </Bar>
                  {showPlan ? (
                    <Line
                      type="monotone"
                      dataKey="netPlanned"
                      stroke="var(--color-netPlanned)"
                      strokeWidth={2}
                      strokeDasharray="5 4"
                      strokeOpacity={0.95}
                      dot={false}
                      activeDot={false}
                      isAnimationActive={animate}
                      animationDuration={500}
                      animationBegin={160}
                      animationEasing="ease-out"
                    />
                  ) : null}
                  <Line
                    type="monotone"
                    dataKey="netActual"
                    stroke="var(--color-netActual)"
                    strokeWidth={3}
                    dot={false}
                    activeDot={false}
                    isAnimationActive={animate}
                    animationDuration={700}
                    animationBegin={200}
                    animationEasing="ease-out"
                  />
                  {showPlan ? (
                    <Line
                      type="monotone"
                      dataKey="incomePlanned"
                      stroke="transparent"
                      strokeWidth={0}
                      dot={false}
                      activeDot={false}
                      legendType="none"
                      isAnimationActive={false}
                    />
                  ) : null}
                  {showPlan ? (
                    <Line
                      type="monotone"
                      dataKey="expensePlanned"
                      stroke="transparent"
                      strokeWidth={0}
                      dot={false}
                      activeDot={false}
                      legendType="none"
                      isAnimationActive={false}
                    />
                  ) : null}
                </>
              ) : null}
            </ComposedChart>
          </ChartContainer>
        </div>
      )}
    </section>
  );
}
