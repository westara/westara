"use client";

import {
  type FocusEvent as ReactFocusEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useMemo,
  useState,
} from "react";

import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useAmountHiddenLabel } from "@/hooks/use-uebersicht-copy";
import {
  type BridgeCashflowDailySeries,
  buildBridgeCashflowDailyPlot,
} from "@/lib/captain/bridge/bridge-cashflow-daily-shared";
import {
  BRIDGE_CASHFLOW_TREND_VIEW_H,
  BRIDGE_CASHFLOW_TREND_VIEW_W,
} from "@/lib/captain/bridge/bridge-cashflow-trend-shared";
import { cn } from "@/lib/utils";

type BridgeCashflowDailyProps = {
  series: BridgeCashflowDailySeries;
  /** Localized month name for the screen-reader summary. */
  monthLabel: string;
};

function barClass(tone: string): string {
  if (tone === "above" || tone === "above-partial") {
    return "bridge-cashflow-daily__bar--above";
  }
  if (tone === "partial") return "bridge-cashflow-trend__bar--partial";
  return "bridge-cashflow-daily__bar--muted";
}

/**
 * Current-month daily spend. Bars grow up from the baseline.
 * Crimson marks a day more than 35% above the 4-week average.
 */
export function BridgeCashflowDaily({
  series,
  monthLabel,
}: BridgeCashflowDailyProps) {
  const charts = useBridgeCopy().charts;
  const { money } = useFormatBaseMoney();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const amountHiddenLabel = useAmountHiddenLabel();
  /** Eye on: names and tooltips say “Betrag ausgeblendet”, never the value. */
  const spokenMoney = (text: string) =>
    amountsHidden ? amountHiddenLabel : text;
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const plot = useMemo(() => buildBridgeCashflowDailyPlot(series), [series]);

  const handlePointerLeave = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      if (event.pointerType !== "mouse") return;
      setHoverIndex(null);
    },
    [],
  );

  const handleBlur = useCallback((event: ReactFocusEvent<HTMLElement>) => {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    setHoverIndex(null);
  }, []);

  if (!plot) return null;

  const last = series.points[series.points.length - 1];
  const lastAmount = last ? money(last.expense) : "";
  const aria = charts.cashflowDailyAria(
    monthLabel,
    String(series.throughDay),
    spokenMoney(lastAmount),
  );
  const avgText = series.avgPerDay != null ? money(series.avgPerDay) : null;
  const active = hoverIndex != null ? (plot.bars[hoverIndex] ?? null) : null;
  const tipAmount = active ? money(active.expense) : null;
  const tipTopPct =
    active == null
      ? null
      : Math.max(
          4,
          Math.min(72, ((active.y - 6) / BRIDGE_CASHFLOW_TREND_VIEW_H) * 100),
        );

  return (
    <section
      className="bridge-cashflow-trend bridge-cashflow-trend--spark-only bridge-cashflow-trend--tile bridge-cashflow-daily"
      aria-label={aria}
      data-bridge-cashflow-daily={series.points.length}
      data-bridge-cashflow-daily-above={
        series.points.filter((point) => point.aboveAvg).length
      }
      onBlur={handleBlur}
    >
      <div className="bridge-cashflow-trend__series">
        {active && tipAmount != null && tipTopPct != null ? (
          <span
            className="bridge-net-worth-trend__tip bridge-cashflow-trend__tip"
            style={{
              left: `clamp(2.5rem, ${((active.x + active.width / 2) / BRIDGE_CASHFLOW_TREND_VIEW_W) * 100}%, calc(100% - 2.5rem))`,
              top: `${tipTopPct}%`,
            }}
            aria-hidden
          >
            {amountsHidden ? (
              <BridgePrivacyDots text={tipAmount} />
            ) : (
              <FormattedAmount
                text={tipAmount}
                announce={false}
                zero="figure"
              />
            )}
          </span>
        ) : null}
        <svg
          viewBox={`0 0 ${BRIDGE_CASHFLOW_TREND_VIEW_W} ${BRIDGE_CASHFLOW_TREND_VIEW_H}`}
          className="bridge-cashflow-trend__plot"
          preserveAspectRatio="none"
          role="img"
          aria-label={aria}
          onPointerLeave={handlePointerLeave}
        >
          <defs>
            <pattern
              id="bridge-cashflow-daily-hatch"
              width="4"
              height="4"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(35)"
            >
              <line
                x1="0"
                y1="0"
                x2="0"
                y2="4"
                className="bridge-cashflow-trend__hatch-line"
              />
            </pattern>
          </defs>
          <line
            x1={1}
            x2={plot.width - 1}
            y1={plot.baselineY}
            y2={plot.baselineY}
            className="bridge-cashflow-trend__zero"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
          {plot.avgY != null ? (
            <line
              x1={1}
              x2={plot.width - 1}
              y1={plot.avgY}
              y2={plot.avgY}
              className="bridge-cashflow-daily__avg"
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
          ) : null}
          {plot.bars.map((bar) => {
            const amount = spokenMoney(money(bar.expense));
            const caption = bar.aboveAvg
              ? charts.cashflowDailyBarAbove(String(bar.day), amount)
              : charts.cashflowDailyBarAria(String(bar.day), amount);
            const rx = Math.min(1.8, bar.height / 2);
            return (
              <g
                key={bar.day}
                className="bridge-cashflow-trend__column"
                data-active={active?.index === bar.index ? "1" : undefined}
                data-tone={bar.tone}
              >
                <title>{caption}</title>
                <rect
                  x={bar.hitX}
                  y={bar.hitY}
                  width={bar.hitWidth}
                  height={bar.hitHeight}
                  className="bridge-cashflow-trend__hit"
                  onPointerEnter={() => setHoverIndex(bar.index)}
                  onPointerDown={() => setHoverIndex(bar.index)}
                  aria-label={caption}
                />
                <rect
                  x={bar.x}
                  y={bar.y}
                  width={bar.width}
                  height={bar.height}
                  rx={rx}
                  className={cn(
                    "bridge-cashflow-trend__bar",
                    barClass(bar.tone),
                  )}
                  pointerEvents="none"
                />
                {bar.partial ? (
                  <rect
                    x={bar.x}
                    y={bar.y}
                    width={bar.width}
                    height={bar.height}
                    rx={rx}
                    fill="url(#bridge-cashflow-daily-hatch)"
                    pointerEvents="none"
                    opacity={0.55}
                  />
                ) : null}
              </g>
            );
          })}
        </svg>
        <div className="bridge-cashflow-trend__months" aria-hidden>
          {plot.bars.map((bar) =>
            bar.showLabel ? (
              <span
                key={`${bar.day}-label`}
                className="bridge-cashflow-trend__month"
                style={{
                  left: `${((bar.hitX + bar.hitWidth / 2) / BRIDGE_CASHFLOW_TREND_VIEW_W) * 100}%`,
                }}
              >
                {bar.day}
              </span>
            ) : null,
          )}
        </div>
      </div>
      {avgText != null ? (
        <p className="captain-type-meta text-muted-foreground">
          {amountsHidden ? (
            <BridgePrivacyDots text={charts.cashflowDailyAvg(avgText)} />
          ) : (
            charts.cashflowDailyAvg(avgText)
          )}
        </p>
      ) : null}
    </section>
  );
}
