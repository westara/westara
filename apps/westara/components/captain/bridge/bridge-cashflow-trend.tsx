"use client";

import {
  type FocusEvent as ReactFocusEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useAmountHiddenLabel } from "@/hooks/use-uebersicht-copy";
import type {
  BridgeCashflowTrendPoint,
  BridgeCashflowTrendWindow,
} from "@/lib/captain/bridge/bridge-cashflow-trend-shared";
import {
  BRIDGE_CASHFLOW_TREND_PAD,
  BRIDGE_CASHFLOW_TREND_VIEW_H,
  BRIDGE_CASHFLOW_TREND_VIEW_W,
  BRIDGE_CASHFLOW_TREND_WINDOW_DEFAULT,
  bridgeCashflowTrendBarCaption,
  bridgeCashflowTrendDirection,
  bridgeCashflowTrendSummary,
  buildBridgeCashflowTrendPlot,
  listBridgeCashflowChartWindows,
  listBridgeCashflowTrendWindows,
  readBridgeCashflowTrendWindow,
  resolveBridgeCashflowTrendWindow,
  sliceBridgeCashflowTrendPoints,
  subscribeBridgeCashflowTrendWindow,
  writeBridgeCashflowTrendWindow,
} from "@/lib/captain/bridge/bridge-cashflow-trend-shared";
import { CAPTAIN_STATUS_POSITIVE_TEXT } from "@/lib/captain/core/ui-classes-shared";
import { cn } from "@/lib/utils";

type BridgeCashflowTrendProps = {
  points: BridgeCashflowTrendPoint[];
  className?: string;
  /**
   * When true, keep the signed-bar plot but omit the trailing net amount
   * (e.g. Bridge period = Last — month Net KPI already owns that number).
   */
  hideTrailingNet?: boolean;
  /** When true, omit the “6 months” label — parent KPI already owns it. */
  hideLabel?: boolean;
  /** Parent title row owns the 6m · year chips. */
  hideWindows?: boolean;
  /** Open calendar month — lighter/hatched partial bar. */
  partialMonth?: { year: number; month: number } | null;
  /**
   * Haushalt dashboard: one line under the bars, best and weakest month
   * and the average, for the window shown (closed months only).
   */
  summary?: boolean;
};

function netToneClass(net: number): string {
  if (net > 0) return CAPTAIN_STATUS_POSITIVE_TEXT;
  return "text-muted-foreground";
}

/** Partial open month: keep gold when net is positive, muted when not. */
function barFillClass(
  tone: "gold" | "muted" | "partial",
  netActual: number,
): string {
  if (tone === "gold" || (tone === "partial" && netActual > 0)) {
    return "fill-[var(--captain-gold)]";
  }
  if (tone === "partial") return "bridge-cashflow-trend__bar--partial";
  return "fill-muted-foreground/40";
}

/** Monat · 6m · year chips. Monat is daily spend; the others stay signed saldo. */
export function BridgeCashflowTrendWindows({
  points,
  monthAvailable = false,
}: {
  points: BridgeCashflowTrendPoint[];
  /** True when the selected This · Last month has daily spend to plot. */
  monthAvailable?: boolean;
}) {
  const charts = useBridgeCopy().charts;
  const storedWindow = useSyncExternalStore(
    subscribeBridgeCashflowTrendWindow,
    readBridgeCashflowTrendWindow,
    () => BRIDGE_CASHFLOW_TREND_WINDOW_DEFAULT,
  );
  const availableWindows = listBridgeCashflowChartWindows(
    points,
    monthAvailable,
  );
  if (availableWindows.length < 2) return null;
  const windowId = resolveBridgeCashflowTrendWindow(
    storedWindow,
    availableWindows,
  );
  const asOfYear = points[points.length - 1]?.year;
  const windowChip = (id: BridgeCashflowTrendWindow) => {
    if (id === "month") return charts.cashflowTrendWindowMonth;
    if (id === "year" && asOfYear != null) {
      return charts.cashflowTrendWindowYear(asOfYear);
    }
    return charts.cashflowTrendWindow6m;
  };

  return (
    <fieldset className="bridge-cashflow-trend__windows">
      <legend className="sr-only">{charts.cashflowTrendWindowAria}</legend>
      {availableWindows.map((id) => {
        const activeWindow = id === windowId;
        return (
          <button
            key={id}
            type="button"
            className={cn(
              "bridge-cashflow-trend__window captain-focus-ring",
              activeWindow && "bridge-cashflow-trend__window--active",
            )}
            aria-pressed={activeWindow}
            onClick={() => {
              if (!activeWindow) writeBridgeCashflowTrendWindow(id);
            }}
          >
            {windowChip(id)}
          </button>
        );
      })}
    </fieldset>
  );
}

/**
 * Compact signed saldo bars for Bridge cashflow — not the full Actuals chart.
 * Optional 6m · year chips; series is independent of This · Last.
 */
export function BridgeCashflowTrend({
  points,
  className,
  hideTrailingNet = false,
  hideLabel = false,
  hideWindows = false,
  partialMonth = null,
  summary = false,
}: BridgeCashflowTrendProps) {
  const charts = useBridgeCopy().charts;
  const { signed } = useFormatBaseMoney();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const amountHiddenLabel = useAmountHiddenLabel();
  /** Eye on: names and tooltips say “Betrag ausgeblendet”, never the value. */
  const spokenMoney = (text: string) =>
    amountsHidden ? amountHiddenLabel : text;
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const storedWindow = useSyncExternalStore(
    subscribeBridgeCashflowTrendWindow,
    readBridgeCashflowTrendWindow,
    () => BRIDGE_CASHFLOW_TREND_WINDOW_DEFAULT,
  );

  const availableWindows = useMemo(
    () => listBridgeCashflowTrendWindows(points),
    [points],
  );
  const windowId = resolveBridgeCashflowTrendWindow(
    storedWindow,
    availableWindows,
  );
  const visible = useMemo(
    () => sliceBridgeCashflowTrendPoints(points, windowId),
    [points, windowId],
  );
  const partialYear = partialMonth?.year ?? null;
  const partialMonthNumber = partialMonth?.month ?? null;
  const plot = useMemo(
    () =>
      buildBridgeCashflowTrendPlot(
        visible,
        undefined,
        undefined,
        undefined,
        partialYear != null && partialMonthNumber != null
          ? { year: partialYear, month: partialMonthNumber }
          : null,
      ),
    [visible, partialYear, partialMonthNumber],
  );
  const showWindowToggle = availableWindows.length > 1;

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

  if (visible.length < 2 || !plot) return null;

  const direction = bridgeCashflowTrendDirection(visible);
  const last = visible[visible.length - 1];
  if (!last) return null;

  const lastNetLabel = signed(last.netActual);
  const firstLabel = visible[0]?.label ?? "";
  const aria = charts.cashflowTrendAria(
    visible.length,
    firstLabel,
    last.label,
    spokenMoney(lastNetLabel),
  );
  const zeroX1 = BRIDGE_CASHFLOW_TREND_PAD.left;
  const zeroX2 = plot.width - BRIDGE_CASHFLOW_TREND_PAD.right;
  const active = hoverIndex != null ? (plot.bars[hoverIndex] ?? null) : null;
  const tipNet = active ? signed(active.netActual) : null;
  const tipLabel = active?.label ?? null;
  const tipTopPct =
    active == null
      ? null
      : Math.max(
          4,
          Math.min(
            72,
            ((Math.min(active.y, plot.zeroY) - 6) /
              BRIDGE_CASHFLOW_TREND_VIEW_H) *
              100,
          ),
        );

  return (
    <section
      className={cn(
        "bridge-cashflow-trend",
        hideTrailingNet && "bridge-cashflow-trend--spark-only",
        hideLabel && "bridge-cashflow-trend--tile",
        className,
      )}
      aria-label={aria}
      data-bridge-cashflow-trend={direction}
      data-bridge-cashflow-trend-plot="bars"
      data-bridge-cashflow-trend-window={windowId}
      data-bridge-cashflow-trend-bars={visible.length}
      onBlur={handleBlur}
    >
      {hideLabel && hideWindows ? null : (
        <div className="bridge-cashflow-trend__header">
          {hideLabel ? null : (
            <p className="bridge-cashflow-trend__label" aria-hidden>
              {charts.cashflowTrendLabel(visible.length)}
            </p>
          )}
          {hideWindows || !showWindowToggle ? null : (
            <BridgeCashflowTrendWindows points={points} />
          )}
        </div>
      )}
      <div className="bridge-cashflow-trend__series">
        {active && tipNet != null && tipLabel != null && tipTopPct != null ? (
          <span
            className="bridge-net-worth-trend__tip bridge-cashflow-trend__tip"
            style={{
              left: `clamp(2.5rem, ${((active.x + active.width / 2) / BRIDGE_CASHFLOW_TREND_VIEW_W) * 100}%, calc(100% - 2.5rem))`,
              top: `${tipTopPct}%`,
            }}
            aria-hidden
          >
            <span className="sr-only">
              {bridgeCashflowTrendBarCaption(tipLabel, spokenMoney(tipNet))}
            </span>
            {amountsHidden ? (
              <BridgePrivacyDots text={tipNet} />
            ) : (
              <FormattedAmount text={tipNet} announce={false} zero="figure" />
            )}
          </span>
        ) : null}
        <svg
          viewBox={`0 0 ${BRIDGE_CASHFLOW_TREND_VIEW_W} ${BRIDGE_CASHFLOW_TREND_VIEW_H}`}
          className="bridge-cashflow-trend__plot"
          preserveAspectRatio="none"
          role="img"
          aria-label={aria}
          data-active={active ? "1" : undefined}
          onPointerLeave={handlePointerLeave}
        >
          <defs>
            <pattern
              id="bridge-cashflow-partial-hatch"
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
            x1={zeroX1}
            x2={zeroX2}
            y1={plot.zeroY}
            y2={plot.zeroY}
            className="bridge-cashflow-trend__zero"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
          {plot.bars.map((bar) => {
            const rx = Math.min(1.8, bar.height / 2);
            const caption = bridgeCashflowTrendBarCaption(
              bar.label,
              spokenMoney(signed(bar.netActual)),
            );
            return (
              <g
                key={`${bar.year}-${bar.month}`}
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
                    barFillClass(bar.tone, bar.netActual),
                  )}
                  pointerEvents="none"
                />
                {bar.tone === "partial" ? (
                  <rect
                    x={bar.x}
                    y={bar.y}
                    width={bar.width}
                    height={bar.height}
                    rx={rx}
                    fill="url(#bridge-cashflow-partial-hatch)"
                    pointerEvents="none"
                    opacity={0.55}
                  />
                ) : null}
              </g>
            );
          })}
        </svg>
        <div className="bridge-cashflow-trend__months" aria-hidden>
          {plot.bars.map((bar) => (
            <span
              key={`${bar.year}-${bar.month}-label`}
              className="bridge-cashflow-trend__month"
              style={{
                left: `${((bar.hitX + bar.hitWidth / 2) / BRIDGE_CASHFLOW_TREND_VIEW_W) * 100}%`,
              }}
            >
              {bar.label}
            </span>
          ))}
        </div>
      </div>
      {summary ? (
        <BridgeCashflowTrendSummaryLine
          points={visible}
          partialMonth={partialMonth}
        />
      ) : null}
      {hideTrailingNet ? null : (
        <p
          className={cn(
            "bridge-cashflow-trend__net font-mono tabular-nums",
            !amountsHidden && netToneClass(last.netActual),
            amountsHidden && "text-muted-foreground",
          )}
          aria-hidden
        >
          {amountsHidden ? (
            <BridgePrivacyDots text={lastNetLabel} />
          ) : (
            lastNetLabel
          )}
        </p>
      )}
    </section>
  );
}

function BridgeCashflowTrendSummaryLine({
  points,
  partialMonth,
}: {
  points: readonly BridgeCashflowTrendPoint[];
  partialMonth: { year: number; month: number } | null;
}) {
  const charts = useBridgeCopy().charts;
  const { signed } = useFormatBaseMoney();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const summary = bridgeCashflowTrendSummary(points, partialMonth);
  if (!summary) return null;
  const figure = (value: number) =>
    amountsHidden ? (
      <BridgePrivacyDots text={signed(value)} />
    ) : (
      <FormattedAmount text={signed(value)} zero="figure" />
    );
  const facts = [
    {
      key: "best",
      label: charts.trendBest,
      month: summary.best.label,
      value: summary.best.netActual,
    },
    {
      key: "worst",
      label: charts.trendWorst,
      month: summary.worst.label,
      value: summary.worst.netActual,
    },
    {
      key: "average",
      label: charts.trendAverage,
      month: null,
      value: summary.average,
    },
  ];
  return (
    <dl className="bridge-cashflow-trend__summary">
      {facts.map((fact) => (
        <div
          key={fact.key}
          className="bridge-cashflow-trend__summary-fact"
          data-fact={fact.key}
          data-sign={fact.value > 0 ? "up" : fact.value < 0 ? "down" : "zero"}
        >
          <dt>{fact.label}</dt>
          <dd>
            {fact.month ? (
              <span className="bridge-cashflow-trend__summary-month">
                {fact.month}
              </span>
            ) : null}
            <span className="bridge-cashflow-trend__summary-value">
              {figure(fact.value)}
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
