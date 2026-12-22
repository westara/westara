"use client";

import { ArrowRight, FileSpreadsheet } from "lucide-react";
import Link from "next/link";
import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import {
  FormattedAmount,
  FormattedDate,
} from "@/components/ui/formatted-amount";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useUebersichtCopy } from "@/hooks/use-uebersicht-copy";
import type { BridgeNetWorthTrend } from "@/lib/captain/bridge/family-wealth-shared";
import {
  BRIDGE_NET_WORTH_SERIES_PAD,
  BRIDGE_NET_WORTH_SERIES_VIEW_H,
  BRIDGE_NET_WORTH_SERIES_VIEW_W,
  BRIDGE_NET_WORTH_WINDOW_DEFAULT,
  bridgeNetWorthMeanY,
  bridgeNetWorthPlotValues,
  bridgeNetWorthRecordStartDate,
  bridgeNetWorthTodayYmd,
  buildBridgeNetWorthSeriesAreaPath,
  buildBridgeNetWorthSeriesPoints,
  buildBridgeNetWorthSeriesStrokeEnd,
  formatBridgeNetWorthTrendAria,
  formatBridgeNetWorthTrendHover,
  formatBridgeNetWorthTrendPct,
  formatBridgeNetWorthTrendRangeChip,
  listBridgeNetWorthWindows,
  nearestBridgeNetWorthSeriesIndex,
  readBridgeNetWorthWindow,
  resolveBridgeNetWorthWindow,
  sliceBridgeNetWorthTrend,
  subscribeBridgeNetWorthWindow,
  writeBridgeNetWorthWindow,
} from "@/lib/captain/bridge/family-wealth-shared";
import {
  buildSmoothedNetWorthPaths,
  buildSmoothedNetWorthSeries,
  nearestSmoothedNetWorthDay,
  type SmoothedNetWorthSeries,
  smoothedNetWorthMarkerY,
  smoothedNetWorthX,
} from "@/lib/captain/bridge/net-worth-smoothing-shared";
import {
  formatUebersichtChartAria,
  formatUebersichtRangeLabel,
  formatUebersichtSinceChip,
  summarizeUebersichtRange,
} from "@/lib/captain/bridge/uebersicht-header-shared";
import { formatFamilyWealthMessage } from "@/lib/captain/core/family-wealth-copy-loader";
import { FAMILY_WEALTH_ACCOUNTS_HREF } from "@/lib/captain/core/family-wealth-onboarding-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

type BridgeNetWorthTrendProps = {
  trend: BridgeNetWorthTrend | null;
  /** Wealth-chapter Explain — sits with the range chips, not on Gesamt. */
  explain?: ReactNode;
  /** Hide “Vermögen” — the gold total above already names the series. */
  hideTitle?: boolean;
  /**
   * Show the Day-1 baseline horizon with encouraging copy and actions when
   * fewer than two daily points exist yet.
   */
  showEmptyBaseline?: boolean;
};

/** CSS pixels kept inside the clip so the 8px end disc is not cut in half. */
const BRIDGE_NET_WORTH_END_DOT_INSET_PX = 5;
/** Used for the first paint, before the series width is measured. */
const BRIDGE_NET_WORTH_END_DOT_INSET_FALLBACK_VIEW = 2.5;

function netWorthTrendToneClass(
  direction: BridgeNetWorthTrend["trendDirection"],
  hasPct: boolean,
): string {
  if (!hasPct) return "text-muted-foreground";
  // Match Bridge day-change: gold up · crimson down · muted flat.
  if (direction === "up") return "captain-text-gold";
  if (direction === "down") return "captain-text-crimson";
  return "text-muted-foreground";
}

function BridgeNetWorthTrendSeries({
  trend,
  hoverIndex,
  onHoverIndexChange,
  scrub,
  drawKey,
  smooth = null,
  chartLabel = null,
}: {
  trend: BridgeNetWorthTrend;
  hoverIndex: number | null;
  onHoverIndexChange: (index: number | null) => void;
  /** Dark pill at the top of the plot, following the scrubbed point. */
  scrub?: ReactNode;
  /** Remounts the stroke so a window change draws the line again. */
  drawKey: string;
  /**
   * Übersicht (PREMIUM-PASS §5): daily closes → 3-day mean → LTTB → monotone
   * cubic. `hoverIndex` is then a daily index. Gold styling is unchanged.
   */
  smooth?: SmoothedNetWorthSeries | null;
  /** Übersicht: `role="img"` name (range, start → end, %). */
  chartLabel?: string | null;
}) {
  const fillUid = useId();
  const fillId = `bridge-nw-fill-${fillUid.replace(/:/g, "")}`;
  const [seriesWidth, setSeriesWidth] = useState(0);
  const seriesObserver = useRef<ResizeObserver | null>(null);
  const bindSeries = useCallback((node: HTMLDivElement | null) => {
    seriesObserver.current?.disconnect();
    seriesObserver.current = null;
    if (!node) return;
    const measure = () => {
      const width = node.getBoundingClientRect().width;
      setSeriesWidth((prev) => (Math.abs(prev - width) < 0.5 ? prev : width));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    seriesObserver.current = observer;
  }, []);

  const rawPlotValues = bridgeNetWorthPlotValues(trend);
  const plotValues = smooth ? smooth.daily.values : rawPlotValues;
  const rawPoints = useMemo(
    () => (smooth ? null : buildBridgeNetWorthSeriesPoints(rawPlotValues)),
    [rawPlotValues, smooth],
  );
  const points = smooth ? smooth.points : rawPoints;
  const insetView =
    seriesWidth > 0
      ? (BRIDGE_NET_WORTH_END_DOT_INSET_PX / seriesWidth) *
        BRIDGE_NET_WORTH_SERIES_VIEW_W
      : BRIDGE_NET_WORTH_END_DOT_INSET_FALLBACK_VIEW;
  const smoothPaths = useMemo(
    () =>
      smooth ? buildSmoothedNetWorthPaths(smooth.points, insetView) : null,
    [insetView, smooth],
  );
  const rawStroke = useMemo(
    () =>
      rawPoints
        ? buildBridgeNetWorthSeriesStrokeEnd(rawPoints, insetView)
        : null,
    [insetView, rawPoints],
  );
  const stroke = smoothPaths
    ? { d: smoothPaths.line, x: smoothPaths.endX, y: smoothPaths.endY }
    : rawStroke;
  const linePath = stroke?.d ?? null;
  const areaPath = smoothPaths
    ? smoothPaths.area
    : rawPoints
      ? buildBridgeNetWorthSeriesAreaPath(
          rawPoints,
          BRIDGE_NET_WORTH_SERIES_VIEW_H,
          BRIDGE_NET_WORTH_SERIES_PAD,
          insetView,
        )
      : null;
  const meanY = bridgeNetWorthMeanY(plotValues);
  const end = points?.at(-1) ?? null;
  const meanX1 = points?.[0]?.x;
  const meanX2 = end?.x;

  const dayCount = plotValues.length;
  const active =
    hoverIndex == null
      ? null
      : smooth
        ? {
            x: smoothedNetWorthX(hoverIndex, dayCount),
            y: smoothedNetWorthMarkerY(smooth, hoverIndex),
            index: hoverIndex,
          }
        : (points?.[hoverIndex] ?? null);
  const onLineEnd =
    active != null &&
    (smooth
      ? active.index === dayCount - 1
      : points != null && active.index === points.length - 1);
  const marker =
    onLineEnd || active == null
      ? stroke
        ? { x: stroke.x, y: stroke.y }
        : null
      : active;

  const handlePointerMove = useCallback(
    (event: ReactPointerEvent<SVGSVGElement>) => {
      if (!points || points.length === 0) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (rect.width <= 0) return;
      const viewX =
        ((event.clientX - rect.left) / rect.width) *
        BRIDGE_NET_WORTH_SERIES_VIEW_W;
      onHoverIndexChange(
        smooth
          ? nearestSmoothedNetWorthDay(smooth.daily.values.length, viewX)
          : nearestBridgeNetWorthSeriesIndex(points, viewX),
      );
    },
    [onHoverIndexChange, points, smooth],
  );

  const handlePointerLeave = useCallback(() => {
    onHoverIndexChange(null);
  }, [onHoverIndexChange]);

  if (!points || !linePath) return null;

  return (
    <div
      key={drawKey}
      ref={bindSeries}
      className="bridge-net-worth-trend__series bridge-net-worth-trend__series--draw"
    >
      <svg
        viewBox={`0 0 ${BRIDGE_NET_WORTH_SERIES_VIEW_W} ${BRIDGE_NET_WORTH_SERIES_VIEW_H}`}
        className="bridge-net-worth-trend__chart"
        role={chartLabel ? "img" : "presentation"}
        aria-label={chartLabel ?? undefined}
        focusable="false"
        preserveAspectRatio="none"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerMove}
      >
        <defs>
          <linearGradient
            id={fillId}
            x1="0"
            y1="0"
            x2="0"
            y2="1"
            gradientUnits="objectBoundingBox"
          >
            <stop
              offset="0%"
              className="bridge-net-worth-trend__fill-stop-top"
            />
            <stop
              offset="48%"
              className="bridge-net-worth-trend__fill-stop-mid"
            />
            <stop
              offset="100%"
              className="bridge-net-worth-trend__fill-stop-floor"
            />
          </linearGradient>
        </defs>
        {areaPath ? (
          <path
            key={`${drawKey}-area`}
            d={areaPath}
            fill={`url(#${fillId})`}
            className="bridge-net-worth-trend__area"
          />
        ) : null}
        {meanY != null && meanX1 != null && meanX2 != null ? (
          <line
            x1={meanX1}
            x2={meanX2}
            y1={meanY}
            y2={meanY}
            className="bridge-net-worth-trend__mean"
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
        <path
          d={linePath}
          fill="none"
          className="bridge-net-worth-trend__line stroke-[var(--captain-gold)]"
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        {active && marker ? (
          <line
            x1={marker.x}
            x2={marker.x}
            y1={BRIDGE_NET_WORTH_SERIES_PAD.top}
            y2={
              BRIDGE_NET_WORTH_SERIES_VIEW_H -
              BRIDGE_NET_WORTH_SERIES_PAD.bottom
            }
            className="bridge-net-worth-trend__hover-rule"
            vectorEffect="non-scaling-stroke"
          />
        ) : null}
      </svg>
      {marker ? (
        <span
          className="bridge-net-worth-trend__end"
          style={{
            ["--bridge-nw-end-x" as string]: `${(marker.x / BRIDGE_NET_WORTH_SERIES_VIEW_W) * 100}%`,
            top: `${(marker.y / BRIDGE_NET_WORTH_SERIES_VIEW_H) * 100}%`,
          }}
          aria-hidden
        />
      ) : null}
      {scrub && active ? (
        <span
          className="bridge-net-worth-trend__tip"
          aria-hidden
          style={{
            left: `clamp(3.25rem, ${(active.x / BRIDGE_NET_WORTH_SERIES_VIEW_W) * 100}%, calc(100% - 3.25rem))`,
          }}
        >
          {scrub}
        </span>
      ) : null}
    </div>
  );
}

function BridgeNetWorthBaselineHorizon({
  dateYmd,
  formatLocale,
  chartTitle,
  copy,
}: {
  dateYmd: string;
  formatLocale: string;
  chartTitle: string;
  copy: ReturnType<typeof useFamilyWealthCopy>;
}) {
  const uid = useId().replace(/:/g, "");
  const washId = `bridge-nw-base-wash-${uid}`;
  const lineId = `bridge-nw-base-line-${uid}`;
  const dateLabel = formatDate(dateYmd, formatLocale);
  const startLabel = formatFamilyWealthMessage(
    copy.bridgeNetWorthBaselineStart,
    { date: dateLabel },
  );

  return (
    <section
      className="bridge-net-worth-trend bridge-net-worth-trend--untitled bridge-net-worth-trend--baseline"
      aria-label={chartTitle}
      data-testid="bridge-net-worth-baseline"
    >
      <div
        className="bridge-net-worth-trend__horizon bridge-net-worth-trend__horizon--draw"
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 320 56"
          className="bridge-net-worth-trend__horizon-svg"
          role="presentation"
          aria-hidden="true"
          preserveAspectRatio="none"
          focusable="false"
        >
          <defs>
            <linearGradient
              id={washId}
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1="14"
              x2="0"
              y2="56"
            >
              <stop
                offset="0%"
                className="bridge-net-worth-trend__baseline-wash-start"
              />
              <stop
                offset="58%"
                className="bridge-net-worth-trend__baseline-wash-mid"
              />
              <stop
                offset="100%"
                className="bridge-net-worth-trend__baseline-wash-end"
              />
            </linearGradient>
            <linearGradient
              id={lineId}
              gradientUnits="userSpaceOnUse"
              x1="0"
              y1="0"
              x2="320"
              y2="0"
            >
              <stop
                offset="0%"
                className="bridge-net-worth-trend__baseline-line-start"
              />
              <stop
                offset="48%"
                className="bridge-net-worth-trend__baseline-line-mid"
              />
              <stop
                offset="100%"
                className="bridge-net-worth-trend__baseline-line-end"
              />
            </linearGradient>
          </defs>
          <path
            d="M 0 38 C 36 38 56 30 92 31 S 148 33 184 24 S 242 25 278 18 S 304 15 320 14 L 320 56 L 0 56 Z"
            fill={`url(#${washId})`}
          />
          <path
            d="M 0 38 C 36 38 56 30 92 31 S 148 33 184 24 S 242 25 278 18 S 304 15 320 14"
            stroke={`url(#${lineId})`}
            className="bridge-net-worth-trend__horizon-line"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1="80"
            y1="48"
            x2="80"
            y2="54"
            className="bridge-net-worth-trend__horizon-tick"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1="160"
            y1="48"
            x2="160"
            y2="54"
            className="bridge-net-worth-trend__horizon-tick"
            vectorEffect="non-scaling-stroke"
          />
          <line
            x1="240"
            y1="48"
            x2="240"
            y2="54"
            className="bridge-net-worth-trend__horizon-tick"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <span className="bridge-net-worth-trend__baseline-anchor">
          <span className="bridge-net-worth-trend__baseline-halo" />
          <span className="bridge-net-worth-trend__end bridge-net-worth-trend__baseline-dot" />
        </span>
      </div>

      <div className="bridge-net-worth-trend__baseline-body">
        <div className="bridge-net-worth-trend__baseline-copy">
          <p className="bridge-net-worth-trend__baseline-date captain-type-chrome">
            {startLabel.includes(dateLabel) ? (
              <>
                {startLabel.slice(0, startLabel.indexOf(dateLabel))}
                <FormattedDate text={dateLabel} />
                {startLabel.slice(
                  startLabel.indexOf(dateLabel) + dateLabel.length,
                )}
              </>
            ) : (
              startLabel
            )}
          </p>
          <p className="bridge-net-worth-trend__baseline-title">
            {copy.bridgeNetWorthBaselineTitle}
          </p>
          <p className="bridge-net-worth-trend__baseline-text captain-type-meta">
            {copy.bridgeNetWorthBaselineBody}
          </p>
        </div>

        <div className="bridge-net-worth-trend__baseline-actions">
          <Link
            href="/import"
            className="bridge-net-worth-trend__baseline-cta captain-button-outline captain-focus-ring"
          >
            <FileSpreadsheet className="size-3.5 shrink-0" aria-hidden />
            <span>{copy.bridgeNetWorthBaselineImportCta}</span>
          </Link>
          <Link
            href={FAMILY_WEALTH_ACCOUNTS_HREF}
            className="bridge-net-worth-trend__baseline-link captain-focus-ring"
          >
            <span>{copy.bridgeNetWorthBaselineAccountsCta}</span>
            <ArrowRight className="size-3.5 shrink-0" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}

/**
 * Wealth series. On Übersicht (`hideTitle`) the window control is a segment
 * under the line and the window % sits in the active segment. Scrub still
 * shows the point; the resting date · amount pair does not.
 * Domain loads a trailing year; the client slices without a second fetch.
 */
export function BridgeNetWorthTrendStrip({
  trend,
  explain = null,
  hideTitle = false,
  showEmptyBaseline = false,
}: BridgeNetWorthTrendProps) {
  const copy = useFamilyWealthCopy();
  const uebersicht = useUebersichtCopy();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const formatLocale = useFormatLocale();
  const { currency } = useFormatBaseMoney();
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const todayYmd = bridgeNetWorthTodayYmd();
  const storedWindow = useSyncExternalStore(
    subscribeBridgeNetWorthWindow,
    readBridgeNetWorthWindow,
    () => BRIDGE_NET_WORTH_WINDOW_DEFAULT,
  );
  if (!trend) {
    if (!showEmptyBaseline) return null;
    return (
      <BridgeNetWorthBaselineHorizon
        dateYmd={todayYmd}
        formatLocale={formatLocale}
        chartTitle={uebersicht.chartTitle}
        copy={copy}
      />
    );
  }
  const windowId = resolveBridgeNetWorthWindow(trend, storedWindow, todayYmd);
  const visible = sliceBridgeNetWorthTrend(trend, windowId, todayYmd);
  const recordStart = bridgeNetWorthRecordStartDate(trend, windowId, todayYmd);
  // Same `uebersicht.range.since` string as header line 1, sentence-cased.
  const recordStartLabel = recordStart
    ? formatUebersichtSinceChip(
        uebersicht,
        formatDate(recordStart, formatLocale),
        formatLocale,
      )
    : null;

  const rawPlotValues = bridgeNetWorthPlotValues(visible);
  // Übersicht draws daily closes, smoothed for display only (§5). Scrub,
  // callouts and the aria read the raw daily closes.
  const smooth = hideTitle
    ? buildSmoothedNetWorthSeries(rawPlotValues, visible.trendDates)
    : null;
  const plotValues = smooth ? smooth.daily.values : rawPlotValues;
  const plotDates = smooth ? smooth.daily.dates : visible.trendDates;
  const pointCount = plotValues.length;
  if (pointCount < 2) {
    if (!showEmptyBaseline) return null;
    const baselineYmd = plotDates[0] || trend.trendDates[0] || todayYmd;
    return (
      <BridgeNetWorthBaselineHorizon
        dateYmd={baselineYmd}
        formatLocale={formatLocale}
        chartTitle={uebersicht.chartTitle}
        copy={copy}
      />
    );
  }

  const lastIndex = pointCount - 1;
  const startValue = plotValues[0];
  const endValue = plotValues[lastIndex];
  const startCallout =
    startValue != null
      ? formatBridgeNetWorthTrendHover({
          date: plotDates[0] || undefined,
          value: startValue,
          delta: null,
          currency,
          formatLocale,
        })
      : null;
  const endCallout =
    endValue != null
      ? formatBridgeNetWorthTrendHover({
          date: plotDates[lastIndex] || undefined,
          value: endValue,
          delta: null,
          currency,
          formatLocale,
        })
      : null;
  const activeHoverIndex =
    hoverIndex != null && hoverIndex >= 0 && hoverIndex <= lastIndex
      ? hoverIndex
      : null;
  const hoverValue =
    activeHoverIndex != null ? (plotValues[activeHoverIndex] ?? null) : null;
  const hover =
    activeHoverIndex != null && hoverValue != null
      ? formatBridgeNetWorthTrendHover({
          date: plotDates[activeHoverIndex] || undefined,
          value: hoverValue,
          delta: null,
          currency,
          formatLocale,
        })
      : null;

  const hasPct = visible.trendPct != null;
  const pctLabel = formatBridgeNetWorthTrendPct(
    visible.trendPct,
    copy,
    formatLocale,
  );
  const rangeSummary = hideTitle
    ? summarizeUebersichtRange(trend, windowId, todayYmd)
    : null;
  const chartLabel = rangeSummary
    ? formatUebersichtChartAria({
        copy: uebersicht,
        rangeLabel: formatUebersichtRangeLabel(
          rangeSummary,
          uebersicht,
          formatLocale,
        ),
        startValue: rangeSummary.startValue,
        endValue: rangeSummary.endValue,
        pct: rangeSummary.pct,
        currency,
        formatLocale,
        amountsHidden,
      })
    : null;
  const ariaBase = formatBridgeNetWorthTrendAria({
    pointCount,
    trendPct: visible.trendPct,
    direction: visible.trendDirection,
    copy,
    formatLocale,
    windowId,
  });
  const aria =
    recordStartLabel != null ? `${ariaBase}. ${recordStartLabel}` : ariaBase;
  const availableWindows = listBridgeNetWorthWindows(trend, todayYmd);
  const showWindowToggle = availableWindows.length > 1;
  // Übersicht has no % here: the range % is header line 2 (value map §3).
  const pctFigure =
    hasPct && amountsHidden ? (
      <BridgePrivacyDots text={pctLabel} dots="•••" />
    ) : hasPct ? (
      <FormattedAmount text={pctLabel} />
    ) : (
      pctLabel
    );
  const pctEl = (
    <p
      className={cn(
        "bridge-net-worth-trend__pct font-mono tabular-nums",
        !amountsHidden &&
          netWorthTrendToneClass(visible.trendDirection, hasPct),
        amountsHidden && "text-muted-foreground",
      )}
      aria-hidden
    >
      {pctFigure}
    </p>
  );
  const windowsEl = showWindowToggle ? (
    <fieldset className="bridge-net-worth-trend__windows">
      <legend className="sr-only">{copy.bridgeNetWorthTrendWindowAria}</legend>
      {availableWindows.map((id) => {
        const active = id === windowId;
        return (
          <button
            key={id}
            type="button"
            className={cn(
              "bridge-net-worth-trend__window captain-focus-ring",
              active && "bridge-net-worth-trend__window--active",
            )}
            aria-pressed={active}
            onClick={() => {
              if (!active) {
                setHoverIndex(null);
                writeBridgeNetWorthWindow(id);
              }
            }}
          >
            {formatBridgeNetWorthTrendRangeChip(
              id,
              sliceBridgeNetWorthTrend(trend, id, todayYmd).trendValues.length,
              copy,
              active ? recordStartLabel : null,
            )}
          </button>
        );
      })}
    </fieldset>
  ) : (
    <p className="bridge-net-worth-trend__label" aria-hidden>
      {formatBridgeNetWorthTrendRangeChip(
        windowId,
        pointCount,
        copy,
        recordStartLabel,
      )}
    </p>
  );

  // Übersicht: a named group, not a live region around the chips.
  // The chart itself is the role="img" inside.
  const rootA11y = hideTitle
    ? { role: "group" as const, "aria-label": uebersicht.chartTitle }
    : { role: "status" as const, "aria-label": aria };

  return (
    <div
      className={cn(
        "bridge-net-worth-trend",
        hideTitle && "bridge-net-worth-trend--untitled",
      )}
      {...rootA11y}
    >
      {hideTitle ? null : (
        <div className="bridge-net-worth-trend__header">
          <p className="bridge-net-worth-trend__title" aria-hidden>
            {copy.bridgeNetWorthTrendTitle}
          </p>
          {pctEl}
          <div className="bridge-net-worth-trend__tools">
            {explain}
            {windowsEl}
          </div>
        </div>
      )}

      <BridgeNetWorthTrendSeries
        trend={visible}
        drawKey={windowId}
        hoverIndex={
          hoverIndex != null && hoverIndex >= 0 && hoverIndex <= lastIndex
            ? hoverIndex
            : null
        }
        onHoverIndexChange={setHoverIndex}
        smooth={smooth}
        chartLabel={chartLabel}
        scrub={
          hideTitle && hover ? (
            <>
              {hover.dateLabel ? (
                <>
                  <FormattedDate text={hover.dateLabel} announce={false} />
                  <span className="bridge-net-worth-trend__hover-sep">·</span>
                </>
              ) : null}
              {amountsHidden ? (
                <span className="bridge-wealth-hero__mask">••••</span>
              ) : (
                <FormattedAmount text={hover.valueLabel} announce={false} />
              )}
            </>
          ) : null
        }
      />
      {hideTitle ? (
        <div className="bridge-net-worth-trend__range">
          {windowsEl}
          {explain}
        </div>
      ) : null}
      {hover && !hideTitle ? (
        <p className="bridge-net-worth-trend__hover" aria-hidden>
          {hover.dateLabel ? (
            <>
              <FormattedDate text={hover.dateLabel} announce={false} />
              <span className="bridge-net-worth-trend__hover-sep">·</span>
            </>
          ) : null}
          {amountsHidden ? (
            <span className="bridge-wealth-hero__mask">••••</span>
          ) : (
            <FormattedAmount text={hover.valueLabel} announce={false} />
          )}
        </p>
      ) : hideTitle || !(startCallout && endCallout) ? null : (
        <p className="bridge-net-worth-trend__callouts" aria-hidden>
          <span className="bridge-net-worth-trend__callout">
            {startCallout.dateLabel ? (
              <>
                <FormattedDate text={startCallout.dateLabel} announce={false} />
                <span className="bridge-net-worth-trend__hover-sep">·</span>
              </>
            ) : null}
            {amountsHidden ? (
              <BridgePrivacyDots text={startCallout.valueLabel} />
            ) : (
              <FormattedAmount
                text={startCallout.valueLabel}
                announce={false}
              />
            )}
          </span>
          <span className="bridge-net-worth-trend__callout">
            {endCallout.dateLabel ? (
              <>
                <FormattedDate text={endCallout.dateLabel} announce={false} />
                <span className="bridge-net-worth-trend__hover-sep">·</span>
              </>
            ) : null}
            {amountsHidden ? (
              <BridgePrivacyDots text={endCallout.valueLabel} />
            ) : (
              <FormattedAmount text={endCallout.valueLabel} announce={false} />
            )}
          </span>
        </p>
      )}
    </div>
  );
}
