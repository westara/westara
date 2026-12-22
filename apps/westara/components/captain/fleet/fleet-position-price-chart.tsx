"use client";

import { useCallback } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts";

import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
} from "@/components/ui/chart";
import {
  FormattedAmount,
  FormattedDate,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  formatDate,
  formatMoneyChartAxis,
  formatPrice,
} from "@/lib/captain/core/formatters";
import type { PositionChartPoint } from "@/lib/captain/fleet/fleet-position-chart-overlay-shared";
import { pointHasOverlay } from "@/lib/captain/fleet/fleet-position-chart-overlay-shared";

type ChartPointerState = {
  activeLabel?: string | number;
};

type FleetPositionPriceChartProps = {
  points: PositionChartPoint[];
  yDomain: [number, number] | null;
  avgCostLine: number | null;
  avgCostLabel: string;
  sma200Label: string;
  showWalkingAvgCost?: boolean;
  showSma200: boolean;
  splitDates: readonly string[];
  compactDateTicks?: boolean;
  activeDate: string | null;
  formatLocale: string;
  /** Quote / avg-cost currency for the Y axis (instrument, not portfolio base). */
  quoteCurrency?: string;
  closeLabel: string;
  eventLine: (
    event: NonNullable<PositionChartPoint["markEvents"]>[number],
  ) => string;
  markAria: (
    event: NonNullable<PositionChartPoint["markEvents"]>[number],
    date: string,
  ) => string;
  onHoverDate: (date: string | null) => void;
  onPinDate: (date: string) => void;
  chartConfig: ChartConfig;
};

function pointForLabel(
  label: string | number | undefined,
  points: readonly PositionChartPoint[],
): PositionChartPoint | null {
  if (label == null) return null;
  const date = String(label);
  return points.find((point) => point.date === date) ?? null;
}

function PositionChartMarkDot({
  cx,
  cy,
  payload,
  activeDate,
  markAria,
}: {
  cx?: number;
  cy?: number;
  payload?: PositionChartPoint;
  activeDate: string | null;
  markAria: FleetPositionPriceChartProps["markAria"];
}) {
  if (
    cx == null ||
    cy == null ||
    !payload?.markKind ||
    !Number.isFinite(cx) ||
    !Number.isFinite(cy)
  ) {
    return null;
  }

  const highlighted = payload.date === activeDate;
  const filled = payload.markKind !== "sell";
  const radius = highlighted ? 5.5 : 4.25;
  const firstEvent = payload.markEvents?.[0];

  return (
    <g>
      <circle
        cx={cx}
        cy={cy}
        r={radius}
        fill={filled ? "var(--color-close)" : "var(--background)"}
        stroke={filled ? "var(--background)" : "var(--color-close)"}
        strokeWidth={filled ? 2 : 1.75}
        aria-label={firstEvent ? markAria(firstEvent, payload.date) : undefined}
      />
    </g>
  );
}

function FleetPositionPriceTooltip({
  active,
  payload,
  formatLocale,
  quoteCurrency = "EUR",
  closeLabel,
  avgCostLine,
  avgCostLabel,
  sma200Label,
  eventLine,
}: {
  active?: boolean;
  payload?: ReadonlyArray<{ payload?: PositionChartPoint }>;
  formatLocale: string;
  quoteCurrency?: string;
  closeLabel: string;
  avgCostLine: number | null;
  avgCostLabel: string;
  sma200Label: string;
  eventLine: FleetPositionPriceChartProps["eventLine"];
}) {
  if (!active || !payload?.length) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  const overlayEvents = [
    ...(point.markEvents ?? []),
    ...(point.splitEvents ?? []),
  ];
  const avgCost = point.avgCost ?? avgCostLine;

  return (
    <div className="grid min-w-36 max-w-56 items-start gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-1.5 shadow-xl">
      <p className="captain-type-meta font-medium text-foreground">
        <FormattedDate text={formatDate(point.date, formatLocale)} />
      </p>
      <p className="flex items-baseline justify-between gap-3">
        <span className="captain-type-meta text-muted-foreground">
          {closeLabel}
        </span>
        <span className="font-mono text-sm font-medium tabular-nums text-foreground">
          <FormattedAmount
            text={formatPrice(point.close, formatLocale, quoteCurrency)}
          />
        </span>
      </p>
      {avgCost != null ? (
        <p className="flex items-baseline justify-between gap-3">
          <span className="captain-type-meta text-muted-foreground">
            {avgCostLabel}
          </span>
          <span className="font-mono text-sm tabular-nums text-muted-foreground">
            <FormattedAmount
              text={formatPrice(avgCost, formatLocale, quoteCurrency)}
            />
          </span>
        </p>
      ) : null}
      {point.sma200 != null ? (
        <p className="flex items-baseline justify-between gap-3">
          <span className="captain-type-meta text-muted-foreground">
            {sma200Label}
          </span>
          <span className="font-mono text-sm tabular-nums text-muted-foreground">
            <FormattedAmount
              text={formatPrice(point.sma200, formatLocale, quoteCurrency)}
            />
          </span>
        </p>
      ) : null}
      {overlayEvents.length ? (
        <ul className="space-y-0.5 border-t border-border/40 pt-1.5">
          {overlayEvents.map((event) => (
            <li key={event.id} className="captain-type-meta text-foreground/85">
              <FormattedNumericText text={eventLine(event)} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function FleetPositionPriceChart({
  points,
  yDomain,
  avgCostLine,
  avgCostLabel,
  sma200Label,
  showWalkingAvgCost = false,
  showSma200,
  splitDates,
  compactDateTicks = false,
  activeDate,
  formatLocale,
  quoteCurrency = "EUR",
  closeLabel,
  eventLine,
  markAria,
  onHoverDate,
  onPinDate,
  chartConfig,
}: FleetPositionPriceChartProps) {
  const range =
    yDomain != null ? yDomain[1] - yDomain[0] : Number.POSITIVE_INFINITY;

  const renderMark = useCallback(
    (dotProps: { cx?: number; cy?: number; payload?: PositionChartPoint }) => (
      <PositionChartMarkDot
        cx={dotProps.cx}
        cy={dotProps.cy}
        payload={dotProps.payload}
        activeDate={activeDate}
        markAria={markAria}
      />
    ),
    [activeDate, markAria],
  );

  const handleMove = useCallback(
    (state: ChartPointerState) => {
      const point = pointForLabel(state.activeLabel, points);
      onHoverDate(
        pointHasOverlay(point ?? undefined) ? (point?.date ?? null) : null,
      );
    },
    [onHoverDate, points],
  );

  const handleLeave = useCallback(() => {
    onHoverDate(null);
  }, [onHoverDate]);

  const handleClick = useCallback(
    (state: ChartPointerState) => {
      const point = pointForLabel(state.activeLabel, points);
      if (point && pointHasOverlay(point)) onPinDate(point.date);
    },
    [onPinDate, points],
  );

  const isMobile = useIsMobile();
  const chartMargin = isMobile
    ? { left: 8, right: 28, top: 28, bottom: 8 }
    : { left: 4, right: 16, top: 16, bottom: 4 };

  return (
    <ChartContainer
      config={chartConfig}
      className="h-[17.5rem] w-full md:h-[20rem]"
    >
      <AreaChart
        data={points}
        margin={chartMargin}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        onClick={handleClick}
      >
        <defs>
          <linearGradient id="fleetPriceFill" x1="0" y1="0" x2="0" y2="1">
            <stop
              offset="0%"
              stopColor="var(--color-close)"
              stopOpacity={0.28}
            />
            <stop
              offset="85%"
              stopColor="var(--color-close)"
              stopOpacity={0.04}
            />
            <stop
              offset="100%"
              stopColor="var(--color-close)"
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
          tickFormatter={(value) => {
            const s = String(value);
            if (compactDateTicks && s.length >= 7) return s.slice(0, 7);
            return s.length >= 7 ? s.slice(5) : s;
          }}
          className="captain-type-meta text-muted-foreground"
        />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={range < 4 ? 58 : 52}
          domain={yDomain ?? ["auto", "auto"]}
          tickFormatter={(value) =>
            range < 4
              ? formatPrice(Number(value), formatLocale, quoteCurrency)
              : formatMoneyChartAxis(Number(value), quoteCurrency, formatLocale)
          }
          className="captain-type-meta text-muted-foreground"
        />
        {showWalkingAvgCost ? (
          <Line
            type="stepAfter"
            dataKey="avgCost"
            stroke="var(--color-avgCost)"
            strokeWidth={1.25}
            strokeOpacity={0.78}
            strokeDasharray="5 4"
            dot={false}
            activeDot={false}
            connectNulls={false}
            legendType="none"
            isAnimationActive={false}
          />
        ) : avgCostLine != null ? (
          <ReferenceLine
            y={avgCostLine}
            stroke="var(--color-avgCost)"
            strokeOpacity={0.78}
            strokeDasharray="5 4"
            strokeWidth={1.25}
            ifOverflow="discard"
          />
        ) : null}
        {splitDates.map((date) => (
          <ReferenceLine
            key={date}
            x={date}
            stroke="var(--muted-foreground)"
            strokeOpacity={0.35}
            strokeDasharray="2 4"
            strokeWidth={1}
            ifOverflow="discard"
          />
        ))}
        <ChartTooltip
          allowEscapeViewBox={isMobile ? { x: false, y: false } : undefined}
          cursor={{
            stroke: "var(--border)",
            strokeWidth: 1,
            strokeDasharray: "4 4",
          }}
          content={
            <FleetPositionPriceTooltip
              formatLocale={formatLocale}
              quoteCurrency={quoteCurrency}
              closeLabel={closeLabel}
              avgCostLine={avgCostLine}
              avgCostLabel={avgCostLabel}
              sma200Label={sma200Label}
              eventLine={eventLine}
            />
          }
        />
        {showSma200 ? (
          <Line
            type="monotone"
            dataKey="sma200"
            stroke="var(--color-sma200)"
            strokeWidth={1.25}
            strokeOpacity={0.85}
            dot={false}
            activeDot={false}
            connectNulls={false}
            legendType="none"
            isAnimationActive={false}
          />
        ) : null}
        <Area
          type="monotone"
          dataKey="close"
          stroke="var(--color-close)"
          strokeWidth={2.25}
          fill="url(#fleetPriceFill)"
          dot={renderMark}
          activeDot={{
            r: 4,
            fill: "var(--color-close)",
            stroke: "var(--background)",
            strokeWidth: 2,
          }}
        />
      </AreaChart>
    </ChartContainer>
  );
}
