"use client";

import { ChevronDown, LayoutList, Shapes } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  BridgeAllocationDonut,
  BridgeHeatmapPanel,
} from "@/components/captain/bridge/bridge-allocation-donut";
import { BridgeCashflowOverview } from "@/components/captain/bridge/bridge-cashflow-overview";
import {
  allocationGoldFill,
  chartConfig,
  holdingDisplayLabel,
  holdingFill,
  legendSwatchColor,
  type PieSlice,
} from "@/components/captain/bridge/bridge-charts-helpers";
import { useBridgeDisplayedWealth } from "@/components/captain/bridge/bridge-displayed-wealth";
import { BridgeInstrumentModeToggle } from "@/components/captain/bridge/bridge-instrument-mode-toggle";
import type { ChartConfig } from "@/components/ui/chart";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useCaptainTheme } from "@/hooks/use-captain-theme";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useMaxWidth } from "@/hooks/use-min-width";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { useUebersichtDonutAria } from "@/hooks/use-uebersicht-copy";
import { assignUniqueHoldingEquityFills } from "@/lib/captain/bridge/bridge-allocation-fills-shared";
import type { BridgeAllocationFact } from "@/lib/captain/bridge/bridge-allocation-insight-shared";
import {
  allocationChangeForWindow,
  allocationChangeIsNotable,
  allocationClassLabel,
  allocationHasChangeColumn,
  bridgeAllocationCategoryHref,
  cashCodeFromAllocationKey,
  formatAllocationLegendLabel,
  formatHoldingLegendParts,
  isCashAllocationKey,
  leanAllocationHoldings,
} from "@/lib/captain/bridge/bridge-allocation-legend-shared";
import type { BridgeCashflowOverviewPair } from "@/lib/captain/bridge/bridge-cashflow-overview-shared";
import {
  highlightTargetForAllocationKey,
  readBridgeHighlightTarget,
  resolveAllocationSliceKeyForHighlight,
  subscribeBridgeHighlightTarget,
  writeBridgeHighlightTarget,
} from "@/lib/captain/bridge/bridge-highlight-shared";
import type {
  BridgeAllocationHoldingRow,
  BridgeAllocationSlice,
  BridgeAllocationViewMode,
  BridgeHeatmapCell,
} from "@/lib/captain/bridge/bridge-shared";
import {
  BRIDGE_ALLOCATION_DELTA_WINDOW_DEFAULT,
  BRIDGE_ALLOCATION_VIEW_DEFAULT,
  nextBridgeAllocationDeltaWindow,
  readBridgeAllocationDeltaWindow,
  readBridgeAllocationViewMode,
  subscribeBridgeAllocationDeltaWindow,
  subscribeBridgeAllocationViewMode,
  writeBridgeAllocationDeltaWindow,
  writeBridgeAllocationViewMode,
} from "@/lib/captain/bridge/bridge-shared";
import {
  cashCurrencyChartTheme,
  chartColorCssKey,
} from "@/lib/captain/core/chart-colors-shared";
import {
  formatEurAxisTick,
  formatPercentPoints,
  formatSignedDeltaPct,
} from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

type BridgeChartsProps = {
  allocation: BridgeAllocationSlice[];
  /** Top holdings by weight — enables Categories | Holdings toggle when present. */
  allocationHoldings?: BridgeAllocationHoldingRow[];
  /** Quiet deterministic fact under the instrument (hide when null). */
  allocationFact?: BridgeAllocationFact | null;
  /**
   * Klassen and positions in the book this chart shows.
   * Omitted on marketing previews.
   */
  allocationGlance?: { classCount: number; positionCount: number } | null;
  heatmap: BridgeHeatmapCell[];
  totalAum: number;
  /**
   * Cash ISO codes for smart liquidity labels (EUR / Cash · EUR, USD).
   * When set, re-labels the cash slice with localized generic word.
   */
  cashCurrencies?: string[];
  /** Compact EUR in the donut center — marketing previews in narrow panels. */
  compactNumbers?: boolean;
  /** Narrow marketing/auth preview — stacked allocation, 4-col heatmap. */
  layout?: "default" | "preview" | "hero";
  /** Omit heatmap grid — slimmer landing hero preview. */
  showHeatmap?: boolean;
  /**
   * @deprecated Cashflow is a full-width Bridge section (`BridgeCashflowOverview`
   * with `showKpiStrip`) — do not pair beside allocation on product Bridge.
   * Still accepted for older previews; heatmap stays preview-only.
   */
  cashflow?: BridgeCashflowOverviewPair | null;
  /** Optional sibling panel (Letzte Aktivität) — pairs at lg. */
  companion?: ReactNode;
  /**
   * Allokation shares the desktop row with Letzte Transaktionen.
   * The full 288px donut overflows that column and paints on the trades.
   */
  besideTrades?: boolean;
};

const ALLOCATION_CHART = {
  /** Product morning sheet — pie leads; hole holds Vermögen. */
  default: { size: 288, inner: 92, outer: 136 },
  /**
   * Paired with cashflow (half column) — slightly smaller so card does not
   * dominate the peer instrument.
   */
  defaultPaired: { size: 152, inner: 50, outer: 72 },
  /**
   * Beside Letzte Transaktionen (≥1024 content column). Same ring ratio as
   * the 288px pie, small enough that legend + donut stay inside the card.
   */
  row: { size: 208, inner: 66, outer: 98 },
  /** Phone, donut centered above the legend. */
  phone: { size: 172, inner: 54, outer: 80 },
  /** Narrow tablet — still side by side, more room than a phone. */
  defaultMobile: { size: 220, inner: 70, outer: 104 },
  preview: { size: 172, inner: 54, outer: 81 },
  /** Landing hero — room for treasury KPIs without vertical overflow on mobile. */
  hero: { size: 148, inner: 46, outer: 70 },
} as const;

export function BridgeCharts({
  allocation,
  allocationHoldings = [],
  allocationFact = null,
  allocationGlance = null,
  heatmap,
  totalAum,
  cashCurrencies,
  compactNumbers = false,
  layout = "default",
  showHeatmap = false,
  cashflow = null,
  companion = null,
  besideTrades = false,
}: BridgeChartsProps) {
  const router = useRouter();
  const copy = useBridgeCopy();
  const displayedWealth = useBridgeDisplayedWealth();
  const { money, formatLocale } = useFormatBaseMoney();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const { resolvedTheme } = useCaptainTheme();
  const chartMode = resolvedTheme === "dark" ? "dark" : "light";
  const prefersReducedMotion = usePrefersReducedMotion();
  const isPhone = useMaxWidth(639);
  const isNarrowViewport = useMaxWidth(767);
  /** Hide amount column; keep share + 30d delta. */
  const isCompactAllocation = useMaxWidth(390);
  const isPreview = layout === "preview" || layout === "hero";
  /** Login and marketing previews keep their sample figures. */
  const maskProductAmounts = amountsHidden && !isPreview;
  const preciseMoney = !compactNumbers && !isPreview;
  /** Calm enter animation; off for reduced-motion and static marketing previews. */
  const pieAnimate = !prefersReducedMotion && !isPreview;
  /** Cashflow owns the right column when present; heatmap is preview/fallback only. */
  const showCashflow = !isPreview && cashflow != null;
  const showHeatmapPanel = showHeatmap && !showCashflow;
  const showCompanion = !isPreview && companion != null;
  const hasRightColumn = showCashflow || showHeatmapPanel || showCompanion;
  /** Product allocation: list + pie. Companion (activity) no longer steals the donut. */
  const showDonut = true;
  const chartDims =
    layout === "default" && isPhone
      ? ALLOCATION_CHART.phone
      : layout === "default" && isNarrowViewport
        ? ALLOCATION_CHART.defaultMobile
        : layout === "default" && besideTrades
          ? ALLOCATION_CHART.row
          : layout === "default" && hasRightColumn
            ? ALLOCATION_CHART.defaultPaired
            : layout === "default"
              ? ALLOCATION_CHART.default
              : ALLOCATION_CHART[layout];
  const centerTotal = displayedWealth ?? totalAum;
  const centerAumLabel = isPreview
    ? formatEurAxisTick(centerTotal)
    : money(centerTotal, false);

  const canToggleHoldings =
    !isPreview && allocationHoldings.length > 0 && allocation.length > 0;
  /**
   * Vermögen dashboard (2026-12-21, mockup F): eight rows and „Sonstige“,
   * the household ring's gold shades and the count in the ring.
   */
  const dashboardLean = besideTrades && !isPreview;
  const shownHoldings = useMemo(
    () =>
      dashboardLean
        ? leanAllocationHoldings(allocationHoldings)
        : allocationHoldings,
    [allocationHoldings, dashboardLean],
  );

  // localStorage preference — useSyncExternalStore avoids set-state-in-effect.
  const viewMode = useSyncExternalStore(
    subscribeBridgeAllocationViewMode,
    readBridgeAllocationViewMode,
    () => BRIDGE_ALLOCATION_VIEW_DEFAULT,
  );
  const deltaWindow = useSyncExternalStore(
    subscribeBridgeAllocationDeltaWindow,
    readBridgeAllocationDeltaWindow,
    () => BRIDGE_ALLOCATION_DELTA_WINDOW_DEFAULT,
  );

  /** Shared highlight for donut segment + legend row (hover / tap). */
  const [activeSliceKey, setActiveSliceKey] = useState<string | null>(null);
  const crossHighlightTarget = useSyncExternalStore(
    subscribeBridgeHighlightTarget,
    readBridgeHighlightTarget,
    () => null,
  );
  const updateActiveSliceKey = (next: string | null) => {
    setActiveSliceKey(next);
    if (!isPreview) {
      writeBridgeHighlightTarget(highlightTargetForAllocationKey(next));
    }
  };

  useEffect(() => {
    if (maskProductAmounts && !isPreview) {
      writeBridgeHighlightTarget(null);
    }
  }, [isPreview, maskProductAmounts]);

  const onViewModeChange = (next: BridgeAllocationViewMode) => {
    writeBridgeAllocationViewMode(next);
    updateActiveSliceKey(null);
  };

  const showHoldings = canToggleHoldings && viewMode === "holdings";

  const categoryPie: PieSlice[] = useMemo(
    () =>
      allocation.map((slice) => {
        // Klassen: rolled cash → Bargeld; equity → Aktien (not listing region).
        const label = isCashAllocationKey(slice.key)
          ? copy.charts.sliceLabel("cash")
          : isPreview
            ? slice.label || copy.charts.sliceLabel(slice.key)
            : allocationClassLabel(
                slice.key,
                slice.label,
                copy.charts.sliceLabel,
              );
        const legendLabel = formatAllocationLegendLabel(slice.key, {
          cashCurrencies: cashCurrencies ?? null,
          cashGeneric: copy.kpi.cash,
          fallbackLabel: label,
          equityLabel: isPreview ? undefined : copy.charts.sliceLabel("equity"),
          usEquityLabel: isPreview ? undefined : copy.charts.legendUsEquity,
          euEquityLabel: isPreview ? undefined : copy.charts.legendEuEquity,
          bitcoinLabel: isPreview
            ? undefined
            : copy.charts.sliceLabel("bitcoin"),
          xbtLabel: isPreview ? undefined : copy.charts.sliceLabel("xbt"),
          preciousMetalsLabel: isPreview
            ? undefined
            : copy.charts.sliceLabel("precious_metals"),
        });
        return {
          key: slice.key,
          label,
          legendLabel,
          value: slice.value,
          pct: slice.pct,
          fill: slice.fill,
          href: isPreview
            ? undefined
            : (bridgeAllocationCategoryHref(slice.key) ?? undefined),
          /* Klassen names stay in the UI face — colour lives on the swatch. */
          monoLabel: false,
        };
      }),
    [allocation, cashCurrencies, copy.charts, copy.kpi.cash, isPreview],
  );

  const holdingsPie: PieSlice[] = useMemo(() => {
    const equityFills = assignUniqueHoldingEquityFills(
      shownHoldings
        .filter((row) => row.kind === "holding")
        .map((row) => ({ key: row.key, symbol: row.symbol })),
    );
    return shownHoldings.map((row) => {
      const bitcoinLabel = copy.charts.sliceLabel("bitcoin");
      const xbtLabel = copy.charts.sliceLabel("xbt");
      const parts =
        row.kind === "holding"
          ? formatHoldingLegendParts(row.symbol, row.name)
          : row.kind === "btc"
            ? formatHoldingLegendParts(row.symbol, row.name ?? bitcoinLabel)
            : row.kind === "xbt"
              ? formatHoldingLegendParts(row.symbol, row.name ?? xbtLabel)
              : null;
      const cashLabel = row.kind === "cash" ? copy.kpi.cash : null;
      return {
        key: row.key,
        label: holdingDisplayLabel(row, copy),
        legendLabel: cashLabel ?? parts?.ticker,
        legendRest: cashLabel ? undefined : (parts?.rest ?? undefined),
        value: row.value,
        pct: row.pct,
        fill: holdingFill(row, equityFills),
        href: row.href,
        /* Ticker is muted via CSS; short name / Bargeld use the UI face. */
        monoLabel: false,
        change7dPct: row.change7dPct ?? null,
        change30dPct: row.change30dPct ?? null,
        change90dPct: row.change90dPct ?? null,
      };
    });
  }, [shownHoldings, copy]);

  const basePie = showHoldings ? holdingsPie : categoryPie;
  /** Lean: gold shades by rank, the folded rest a quiet grey. */
  const pieData: PieSlice[] = dashboardLean
    ? basePie.map((slice, index) => ({
        ...slice,
        fill: allocationGoldFill(
          index,
          slice.key === "other" ||
            (showHoldings &&
              shownHoldings.find((row) => row.key === slice.key)?.kind ===
                "other"),
        ),
      }))
    : basePie;
  const allocationGlanceLabel =
    !isPreview && allocationGlance
      ? copy.charts.allocationGlance(
          allocationGlance.classCount,
          allocationGlance.positionCount,
        )
      : "";
  const centerCount =
    dashboardLean && allocationGlance
      ? showHoldings
        ? {
            value: String(allocationGlance.positionCount),
            label: copy.charts.centerPositions,
          }
        : {
            value: String(allocationGlance.classCount),
            label: copy.charts.centerClasses,
          }
      : null;
  /** Portfolio book at zero (and any empty mix) — hint the ring, do not draw slices. */
  const donutEmpty = !pieData.some((slice) => slice.value > 0);
  /**
   * Amount column in Klassen and Positionen above ~390px.
   * Narrow phones keep share + 30d delta only.
   */
  const showSliceValue = !isPreview && !isCompactAllocation;
  /**
   * Show the return column when any of 7d / 30d / 90d has changes and amounts
   * are open, so cycling to a sparser window never hides the period toggle.
   */
  const showDeltaColumn =
    !isPreview &&
    !maskProductAmounts &&
    (allocationHasChangeColumn(pieData, deltaWindow) ||
      allocationHasChangeColumn(pieData, "30d") ||
      allocationHasChangeColumn(pieData, "7d") ||
      allocationHasChangeColumn(pieData, "90d"));
  const deltaWindowShortLabel =
    deltaWindow === "7d"
      ? copy.charts.change7dShort
      : deltaWindow === "90d"
        ? copy.charts.change90dShort
        : copy.charts.change30dShort;
  const formatDeltaAria = (pctText: string) =>
    deltaWindow === "7d"
      ? copy.charts.change7dAria(pctText)
      : deltaWindow === "90d"
        ? copy.charts.change90dAria(pctText)
        : copy.charts.change30dAria(pctText);
  const maskSliceValue = showSliceValue && maskProductAmounts;
  /** Donut name: every segment with its share, no amounts. */
  const donutAria = useUebersichtDonutAria(pieData, formatLocale);
  const effectiveActiveKey = maskProductAmounts
    ? null
    : (activeSliceKey ??
      (isPreview
        ? null
        : resolveAllocationSliceKeyForHighlight(
            pieData,
            crossHighlightTarget,
          )));
  const activeSlice =
    effectiveActiveKey == null
      ? null
      : (pieData.find((slice) => slice.key === effectiveActiveKey) ?? null);
  const activePctText =
    activeSlice == null
      ? null
      : formatPercentPoints(activeSlice.pct, formatLocale);
  const activeValueText =
    activeSlice == null
      ? null
      : money(activeSlice.value, dashboardLean ? false : preciseMoney);
  /**
   * Chart config drives themed CSS vars (`--color-*` under .light / .dark).
   * - Keep standard class keys from BRIDGE_ALLOCATION_CHART_CONFIG (theme pairs).
   * - Add dynamic cash:EUR etc. as cash-EUR with light/dark themes.
   * - Holdings equities use static color (no dual theme yet).
   * Never put raw `cash:EUR` as a CSS var name — colon breaks `var()`.
   */
  const pieConfig = useMemo(() => {
    const cfg: ChartConfig = showHoldings ? {} : { ...chartConfig };

    for (const slice of pieData) {
      const cssKey = chartColorCssKey(slice.key);
      const cashCode = cashCodeFromAllocationKey(slice.key);

      if (cashCode) {
        cfg[cssKey] = {
          label: slice.label,
          ...cashCurrencyChartTheme(cashCode),
        };
        continue;
      }

      if (showHoldings) {
        cfg[cssKey] = {
          label: slice.label,
          color: slice.fill,
        };
        continue;
      }

      // Categories: preserve theme for known slugs (us_equity, bitcoin, …).
      if (!(cssKey in cfg) && !(slice.key in cfg)) {
        cfg[cssKey] = {
          label: slice.label,
          color: slice.fill,
        };
      } else if (cfg[cssKey] && !cfg[cssKey].label) {
        cfg[cssKey] = { ...cfg[cssKey], label: slice.label };
      }
    }

    return cfg;
  }, [pieData, showHoldings]);

  return (
    <div
      className={cn(
        "bridge-charts",
        hasRightColumn && !isPreview && "bridge-charts--paired",
        isPreview && "bridge-charts--preview",
      )}
    >
      <section
        className={cn(
          "bridge-panel bridge-allocation-section",
          isPreview && "bridge-allocation-section--preview",
        )}
      >
        <div className="bridge-instrument-header w-full">
          <div className="bridge-instrument-header__copy">
            {isPreview ? (
              <p className="bridge-section-label bridge-instrument-header__title">
                {copy.charts.allocation}
              </p>
            ) : (
              <Link
                href="/fleet?view=equities"
                className="bridge-section-label bridge-instrument-header__title bridge-allocation-title-link captain-focus-ring"
                aria-label={copy.charts.allocationOpenAria}
              >
                {copy.charts.allocation}
              </Link>
            )}
            {!isPreview ? (
              <p className="bridge-instrument-header__subtitle">
                {showHoldings
                  ? copy.charts.holdingsSubtitle
                  : copy.charts.allocationSubtitle}
              </p>
            ) : null}
            <p className="sr-only">
              {showHoldings
                ? copy.charts.holdingsSrOnly
                : copy.charts.allocationSrOnly}
            </p>
          </div>
          {canToggleHoldings ? (
            <div className="bridge-instrument-header__mode">
              <BridgeInstrumentModeToggle
                ariaLabel={copy.charts.viewAria}
                value={viewMode}
                onChange={onViewModeChange}
                options={[
                  {
                    id: "categories" as const,
                    label: copy.charts.viewCategories,
                    icon: isPhone ? Shapes : undefined,
                  },
                  {
                    id: "holdings" as const,
                    label: copy.charts.viewHoldings,
                    icon: isPhone ? LayoutList : undefined,
                  },
                ]}
              />
            </div>
          ) : null}
        </div>

        {/* biome-ignore lint/a11y/noStaticElementInteractions: clear shared donut/legend highlight when the pointer leaves the instrument (grid layout cannot use fieldset). */}
        <div
          className={cn(
            "bridge-allocation-layout",
            !isPreview && "bridge-allocation-layout--list-first",
            !showDonut && "bridge-allocation-layout--list-only",
            !isPreview && showHoldings && "bridge-allocation-layout--holdings",
          )}
          style={
            {
              "--bridge-alloc-chart-size": `${chartDims.size}px`,
            } as CSSProperties
          }
          onMouseLeave={() => {
            if (!isPreview) updateActiveSliceKey(null);
          }}
          onBlur={(event) => {
            if (
              !isPreview &&
              !event.currentTarget.contains(event.relatedTarget as Node | null)
            ) {
              updateActiveSliceKey(null);
            }
          }}
        >
          <ul
            className={cn(
              "bridge-allocation-legend",
              showSliceValue && "bridge-allocation-legend--valued",
              showDeltaColumn && "bridge-allocation-legend--delta",
            )}
          >
            {showDeltaColumn ? (
              <li className="bridge-allocation-legend-header">
                <span className="bridge-allocation-legend-label" aria-hidden />
                <span className="bridge-allocation-legend-delta-col bridge-allocation-legend-delta-col--head">
                  <button
                    type="button"
                    className="bridge-allocation-delta-switch captain-focus-ring"
                    aria-label={copy.charts.changeWindowSwitchAria(
                      deltaWindowShortLabel,
                    )}
                    data-allocation-delta-window={deltaWindow}
                    onClick={() =>
                      writeBridgeAllocationDeltaWindow(
                        nextBridgeAllocationDeltaWindow(deltaWindow),
                      )
                    }
                  >
                    <span>{deltaWindowShortLabel}</span>
                    <ChevronDown
                      className="bridge-allocation-delta-switch__chevron"
                      aria-hidden
                    />
                  </button>
                </span>
                {showSliceValue ? (
                  <span
                    className="bridge-allocation-legend-value"
                    aria-hidden
                  />
                ) : null}
                <span className="bridge-allocation-legend-pct" aria-hidden />
              </li>
            ) : null}
            {pieData.map((slice) => {
              // Intl percent: U+00A0 before % in de ("46,7 %"), none in en.
              const pctText = formatPercentPoints(
                slice.pct,
                formatLocale,
                isPreview ? 0 : 1,
              );
              const rawChange = allocationChangeForWindow(slice, deltaWindow);
              const hasSignedChange =
                showDeltaColumn &&
                rawChange != null &&
                Number.isFinite(rawChange) &&
                rawChange !== 0;
              const changeText = hasSignedChange
                ? formatSignedDeltaPct(rawChange, formatLocale)
                : null;
              const changeAria = changeText
                ? formatDeltaAria(changeText)
                : null;
              const valueText = showSliceValue
                ? money(slice.value, false)
                : null;
              const displayLabel = slice.legendLabel ?? slice.label;
              const legendRest = slice.legendRest?.trim() || null;
              const legendAria = [
                displayLabel,
                // Eye on: the amount must not reach the accessibility tree.
                maskSliceValue ? null : valueText,
                changeAria,
                // The share is dotted on screen when amounts are hidden, so
                // it stays out of the spoken label too (2026-12-22).
                maskProductAmounts ? null : pctText,
              ]
                .filter(Boolean)
                .join(" · ");
              const rowActive = activeSlice?.key === slice.key;
              const rowDimmed = activeSlice != null && !rowActive;
              const swatch = (
                <span
                  className="bridge-allocation-legend-swatch"
                  style={{
                    backgroundColor: dashboardLean
                      ? slice.fill
                      : legendSwatchColor(slice.key, slice.fill, chartMode),
                  }}
                  aria-hidden
                />
              );
              const labelText = (
                <span
                  className={cn(
                    "bridge-allocation-legend-name min-w-0",
                    slice.monoLabel && "bridge-allocation-legend-name--mono",
                  )}
                >
                  {legendRest ? (
                    <>
                      <span className="bridge-allocation-legend-name__ticker">
                        {displayLabel}
                      </span>
                      <span className="bridge-allocation-legend-name__rest">
                        {` ${legendRest}`}
                      </span>
                    </>
                  ) : (
                    displayLabel
                  )}
                </span>
              );
              const face = (
                <span className="bridge-allocation-legend-face" aria-hidden>
                  {swatch}
                  {labelText}
                </span>
              );
              const highlightHandlers = isPreview
                ? undefined
                : {
                    onMouseEnter: () => updateActiveSliceKey(slice.key),
                    onFocus: () => updateActiveSliceKey(slice.key),
                    onClick: (event: ReactMouseEvent<HTMLLIElement>) => {
                      if (slice.href) {
                        if ((event.target as HTMLElement).closest("a")) return;
                        router.push(slice.href);
                        return;
                      }
                      updateActiveSliceKey(
                        activeSliceKey === slice.key ? null : slice.key,
                      );
                    },
                  };

              return (
                <li
                  key={slice.key}
                  className={cn(
                    "bridge-allocation-legend-row",
                    rowActive && "bridge-allocation-legend-row--active",
                    rowDimmed && "bridge-allocation-legend-row--dimmed",
                  )}
                  {...highlightHandlers}
                >
                  {slice.href ? (
                    <Link
                      href={slice.href}
                      className="bridge-allocation-legend-label captain-focus-ring rounded-sm transition-colors hover:text-foreground"
                      aria-label={
                        maskProductAmounts
                          ? slice.label
                          : slice.key === "precious_metals"
                            ? copy.charts.preciousMetalsOpenAria(pctText)
                            : [
                                copy.charts.holdingOpenAria(
                                  slice.label,
                                  pctText,
                                ),
                                changeAria,
                              ]
                                .filter(Boolean)
                                .join(" · ")
                      }
                      title={slice.label}
                    >
                      {face}
                    </Link>
                  ) : (
                    <span
                      className="bridge-allocation-legend-label"
                      title={slice.label}
                    >
                      <span className="sr-only">{legendAria}</span>
                      {face}
                    </span>
                  )}
                  {showDeltaColumn ? (
                    /* A notable move (±10 %) takes gold or rose. */
                    <span
                      className="bridge-allocation-legend-delta-col"
                      aria-hidden
                    >
                      {changeText ? (
                        <span
                          className="bridge-allocation-legend-chip"
                          data-sign={(rawChange ?? 0) > 0 ? "up" : "down"}
                          data-notable={
                            allocationChangeIsNotable(rawChange, deltaWindow)
                              ? "1"
                              : undefined
                          }
                        >
                          {changeText}
                        </span>
                      ) : null}
                    </span>
                  ) : null}
                  {valueText ? (
                    <span
                      className="bridge-allocation-legend-value"
                      aria-hidden
                    >
                      {maskSliceValue ? (
                        <span className="bridge-allocation-legend-mask">
                          •••••
                        </span>
                      ) : (
                        <FormattedAmount text={valueText} announce={false} />
                      )}
                    </span>
                  ) : null}
                  <span className="bridge-allocation-legend-pct" aria-hidden>
                    {maskProductAmounts ? (
                      <span className="bridge-allocation-legend-mask">•••</span>
                    ) : (
                      <FormattedAmount text={pctText} />
                    )}
                  </span>
                </li>
              );
            })}
          </ul>

          {showDonut || allocationGlanceLabel ? (
            <div className="bridge-allocation-donut-col">
              {showDonut ? (
                <BridgeAllocationDonut
                  chartDims={chartDims}
                  donutEmpty={donutEmpty}
                  pieConfig={pieConfig}
                  donutAria={donutAria}
                  isPreview={isPreview}
                  showHoldings={showHoldings}
                  pieData={pieData}
                  pieAnimate={pieAnimate}
                  dashboardLean={dashboardLean}
                  activeSlice={activeSlice}
                  activeSliceKey={activeSliceKey}
                  activeValueText={activeValueText}
                  activePctText={activePctText}
                  maskProductAmounts={maskProductAmounts}
                  prefersReducedMotion={prefersReducedMotion}
                  centerCount={centerCount}
                  centerAumLabel={centerAumLabel}
                  aumCenterLabel={copy.charts.aumCenter}
                  onSelectSliceKey={updateActiveSliceKey}
                  onOpenHref={(href) => router.push(href)}
                />
              ) : null}
              {allocationGlanceLabel && !dashboardLean ? (
                <p className="bridge-allocation-glance captain-type-meta text-muted-foreground">
                  {allocationGlanceLabel}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
        {!isPreview &&
        allocationFact?.kind === "btc_share_high" &&
        !maskProductAmounts ? (
          <p className="bridge-allocation-fact">
            {copy.charts.factBtcShareHigh(
              copy.charts.sliceLabel("bitcoin"),
              formatPercentPoints(allocationFact.weightPct, formatLocale),
              allocationFact.months,
            )}
          </p>
        ) : null}
      </section>

      {showCompanion ? companion : null}

      {showCashflow && cashflow ? (
        <BridgeCashflowOverview pair={cashflow} emptyDensity="compact" />
      ) : null}

      {showHeatmapPanel ? (
        <BridgeHeatmapPanel
          heatmap={heatmap}
          isPreview={isPreview}
          formatLocale={formatLocale}
          title={copy.charts.momentumHeatmap}
          subtitle={copy.charts.heatmapSubtitle}
          noScoredHoldings={copy.charts.noScoredHoldings}
          weightSuffix={copy.charts.weightSuffix}
        />
      ) : null}
    </div>
  );
}
