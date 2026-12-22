"use client";

import { LayoutList, Shapes } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { Cell, Pie, PieChart } from "recharts";

import { BridgeCashflowOverview } from "@/components/captain/bridge/bridge-cashflow-overview";
import {
  allocationGoldFill,
  chartConfig,
  heatmapTone,
  holdingDisplayLabel,
  holdingFill,
  legendSwatchColor,
  type PieSlice,
  pieCellFill,
  scoreTextColor,
} from "@/components/captain/bridge/bridge-charts-helpers";
import { useBridgeDisplayedWealth } from "@/components/captain/bridge/bridge-displayed-wealth";
import { BridgeInstrumentModeToggle } from "@/components/captain/bridge/bridge-instrument-mode-toggle";
import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { type ChartConfig, ChartContainer } from "@/components/ui/chart";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useCaptainTheme } from "@/hooks/use-captain-theme";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useMaxWidth } from "@/hooks/use-min-width";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { useUebersichtDonutAria } from "@/hooks/use-uebersicht-copy";
import {
  allocationDonutPaddingAngle,
  assignUniqueHoldingEquityFills,
} from "@/lib/captain/bridge/bridge-allocation-fills-shared";
import type { BridgeAllocationFact } from "@/lib/captain/bridge/bridge-allocation-insight-shared";
import {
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
import type {
  BridgeAllocationHoldingRow,
  BridgeAllocationSlice,
  BridgeAllocationViewMode,
  BridgeHeatmapCell,
} from "@/lib/captain/bridge/bridge-shared";
import {
  BRIDGE_ALLOCATION_VIEW_DEFAULT,
  readBridgeAllocationViewMode,
  subscribeBridgeAllocationViewMode,
  writeBridgeAllocationViewMode,
} from "@/lib/captain/bridge/bridge-shared";
import { captainCoinTicker } from "@/lib/captain/bridge/treasury-shared";
import {
  cashCurrencyChartTheme,
  chartColorCssKey,
} from "@/lib/captain/core/chart-colors-shared";
import {
  formatEurAxisTick,
  formatPctPoints,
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

/** Same band as the live donut, when every slice is empty. */
function AllocationGhostRing({
  inner,
  outer,
}: {
  inner: number;
  outer: number;
}) {
  return (
    <div
      className="bridge-allocation-chart__ghost"
      style={
        {
          "--bridge-alloc-inner": `${inner}px`,
          "--bridge-alloc-outer": `${outer}px`,
        } as CSSProperties
      }
      aria-hidden
    />
  );
}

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
   * Vermögen dashboard (2026-12-21, mockup F): five rows and „Sonstige“,
   * the household ring's gold shades, the count in the ring, and a 30-day
   * change only where it is notable.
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

  /** Shared highlight for donut segment + legend row (hover / tap). */
  const [activeSliceKey, setActiveSliceKey] = useState<string | null>(null);

  const onViewModeChange = (next: BridgeAllocationViewMode) => {
    writeBridgeAllocationViewMode(next);
    setActiveSliceKey(null);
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
        change30dPct: row.change30dPct ?? null,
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
  /** No column of dashes: the 30 T column shows when a row has a change. */
  const showDeltaColumn =
    !isPreview && !dashboardLean && allocationHasChangeColumn(pieData);
  const maskSliceValue = showSliceValue && maskProductAmounts;
  /** Donut name: every segment with its share, no amounts. */
  const donutAria = useUebersichtDonutAria(pieData, formatLocale);
  const activeSlice =
    activeSliceKey == null
      ? null
      : (pieData.find((slice) => slice.key === activeSliceKey) ?? null);
  const activePctText =
    activeSlice == null
      ? null
      : formatPercentPoints(activeSlice.pct, formatLocale);
  const activeValueText =
    activeSlice == null ? null : money(activeSlice.value, preciseMoney);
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
                    icon: Shapes,
                  },
                  {
                    id: "holdings" as const,
                    label: copy.charts.viewHoldings,
                    icon: LayoutList,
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
            if (!isPreview) setActiveSliceKey(null);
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
              <li className="bridge-allocation-legend-header" aria-hidden>
                <span className="bridge-allocation-legend-label" />
                {showSliceValue ? (
                  <span className="bridge-allocation-legend-value" />
                ) : null}
                <span className="bridge-allocation-legend-delta-col bridge-allocation-legend-delta-col--head">
                  {copy.charts.change30dShort}
                </span>
                <span className="bridge-allocation-legend-pct" />
              </li>
            ) : null}
            {pieData.map((slice) => {
              // Intl percent: U+00A0 before % in de ("46,7 %"), none in en.
              const pctText = formatPercentPoints(
                slice.pct,
                formatLocale,
                isPreview ? 0 : 1,
              );
              const rawChange = slice.change30dPct;
              const hasSignedChange =
                showDeltaColumn &&
                !maskProductAmounts &&
                rawChange != null &&
                Number.isFinite(rawChange) &&
                rawChange !== 0;
              const changeText = hasSignedChange
                ? formatSignedDeltaPct(rawChange, formatLocale)
                : null;
              /**
               * Lean: every position shows its 30-day move as a chip
               * (2026-12-21); a notable one (±10 %) takes gold or rose.
               */
              const chipText =
                dashboardLean &&
                !maskProductAmounts &&
                rawChange != null &&
                Number.isFinite(rawChange) &&
                rawChange !== 0
                  ? formatSignedDeltaPct(rawChange, formatLocale)
                  : null;
              const chipNotable = allocationChangeIsNotable(rawChange);
              const valueText = showSliceValue
                ? money(slice.value, false)
                : null;
              const displayLabel = slice.legendLabel ?? slice.label;
              const legendRest = slice.legendRest?.trim() || null;
              const legendAria = [
                displayLabel,
                // Eye on: the amount must not reach the accessibility tree.
                maskSliceValue ? null : valueText,
                changeText ? copy.charts.change30dAria(changeText) : null,
                chipText ? copy.charts.change30dAria(chipText) : null,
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
                  {chipText ? (
                    <span
                      className="bridge-allocation-legend-chip"
                      data-sign={(rawChange ?? 0) > 0 ? "up" : "down"}
                      data-notable={chipNotable ? "1" : undefined}
                    >
                      {chipText}
                    </span>
                  ) : null}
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
                    onMouseEnter: () => setActiveSliceKey(slice.key),
                    onFocus: () => setActiveSliceKey(slice.key),
                    onClick: (event: ReactMouseEvent<HTMLLIElement>) => {
                      if (slice.href) {
                        if ((event.target as HTMLElement).closest("a")) return;
                        router.push(slice.href);
                        return;
                      }
                      setActiveSliceKey((prev) =>
                        prev === slice.key ? null : slice.key,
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
                            : copy.charts.holdingOpenAria(slice.label, pctText)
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
                  {showDeltaColumn ? (
                    <span
                      /* Quiet info only: one light grey, never green/red. */
                      className="bridge-allocation-legend-delta-col"
                      aria-hidden
                    >
                      {changeText ?? "–"}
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
                <div
                  className={cn(
                    "bridge-allocation-chart aspect-square shrink-0",
                    donutEmpty && "bridge-allocation-chart--empty",
                  )}
                  style={
                    {
                      height: chartDims.size,
                      width: chartDims.size,
                      // Drive CSS max-size so grid column stays side-by-side on mobile
                      "--bridge-alloc-chart-size": `${chartDims.size}px`,
                    } as CSSProperties
                  }
                >
                  {donutEmpty ? (
                    <AllocationGhostRing
                      inner={chartDims.inner}
                      outer={chartDims.outer}
                    />
                  ) : (
                    <ChartContainer
                      config={pieConfig}
                      role="img"
                      aria-label={donutAria}
                      className="size-full aspect-square"
                      /* Fixed seed size — avoids Recharts 0×0 warn before layout settles. */
                      initialDimension={{
                        width: chartDims.size,
                        height: chartDims.size,
                      }}
                    >
                      <PieChart accessibilityLayer={isPreview}>
                        <Pie
                          key={showHoldings ? "holdings" : "categories"}
                          data={pieData}
                          dataKey="value"
                          nameKey="label"
                          innerRadius={chartDims.inner}
                          outerRadius={chartDims.outer}
                          strokeWidth={1.5}
                          /* Preview sits on a card; product morning sheet is paper. */
                          stroke={
                            isPreview ? "var(--card)" : "var(--background)"
                          }
                          paddingAngle={allocationDonutPaddingAngle(
                            chartDims.outer,
                            2,
                          )}
                          isAnimationActive={pieAnimate}
                          animationBegin={0}
                          /** Recharts default is ~1500ms — keep the pre-refactor calm grow-in. */
                          animationDuration={1500}
                          animationEasing="ease"
                          onMouseEnter={(_, index) => {
                            if (isPreview) return;
                            const key = pieData[index]?.key;
                            if (key) setActiveSliceKey(key);
                          }}
                          onClick={(_, index) => {
                            if (isPreview) return;
                            const slice = pieData[index];
                            if (!slice) return;
                            if (slice.href) {
                              router.push(slice.href);
                              return;
                            }
                            setActiveSliceKey((prev) =>
                              prev === slice.key ? null : slice.key,
                            );
                          }}
                        >
                          {pieData.map((entry) => {
                            const dimmed =
                              activeSlice != null &&
                              activeSlice.key !== entry.key;
                            return (
                              <Cell
                                key={entry.key}
                                fill={
                                  dashboardLean
                                    ? entry.fill
                                    : pieCellFill(entry)
                                }
                                style={{
                                  opacity: dimmed ? 0.38 : 1,
                                  cursor:
                                    !isPreview && entry.href
                                      ? "pointer"
                                      : undefined,
                                  outline: "none",
                                  transition: prefersReducedMotion
                                    ? undefined
                                    : "opacity 160ms ease",
                                }}
                              />
                            );
                          })}
                        </Pie>
                      </PieChart>
                    </ChartContainer>
                  )}
                  {!isPreview &&
                  activeSlice &&
                  activeValueText != null &&
                  activePctText != null ? (
                    <span
                      className="bridge-net-worth-trend__tip bridge-allocation-tip"
                      aria-hidden
                    >
                      {maskProductAmounts ? (
                        <BridgePrivacyDots text={activeValueText} />
                      ) : (
                        <FormattedAmount
                          text={activeValueText}
                          announce={false}
                        />
                      )}
                      <span className="bridge-net-worth-trend__hover-sep">
                        ·
                      </span>
                      {maskProductAmounts ? (
                        <span className="bridge-allocation-legend-mask">
                          •••
                        </span>
                      ) : (
                        <FormattedAmount
                          text={activePctText}
                          announce={false}
                        />
                      )}
                    </span>
                  ) : null}
                  {dashboardLean && centerCount != null ? (
                    // The total is the hero's: the ring says what it holds.
                    <div className="bridge-allocation-center bridge-allocation-center--count">
                      <span className="bridge-allocation-center__count font-mono tabular-nums">
                        {centerCount.value}
                      </span>
                      <span className="bridge-allocation-center__label text-muted-foreground">
                        {centerCount.label}
                      </span>
                    </div>
                  ) : (
                    <div className="bridge-allocation-center">
                      <span className="bridge-allocation-center__label captain-type-label text-muted-foreground">
                        {copy.charts.aumCenter}
                      </span>
                      {maskProductAmounts ? (
                        <BridgePrivacyDots
                          text={centerAumLabel}
                          dots="••••••"
                          className="bridge-allocation-center__value font-semibold tabular-nums text-[var(--captain-gold)]"
                        />
                      ) : (
                        <FormattedAmount
                          text={centerAumLabel}
                          surface="hero"
                          className="bridge-allocation-center__value font-semibold tabular-nums text-[var(--captain-gold)]"
                        />
                      )}
                    </div>
                  )}
                </div>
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
        <section
          className={cn("bridge-panel space-y-5", isPreview && "space-y-3")}
        >
          <div>
            <p className="bridge-section-label">
              {copy.charts.momentumHeatmap}
            </p>
            <p
              className={cn(
                "captain-type-meta mt-1 text-muted-foreground",
                isPreview && "bridge-heatmap-subtitle",
              )}
            >
              {copy.charts.heatmapSubtitle}
            </p>
          </div>
          {heatmap.length > 0 ? (
            <div className="bridge-heatmap-grid">
              {heatmap.map((cell) => {
                const tone = heatmapTone(cell.score);
                return (
                  <div
                    key={cell.id}
                    className={cn(
                      "bridge-heatmap-cell",
                      tone === "strong" && "bridge-heatmap-cell--strong",
                      tone === "neutral" && "bridge-heatmap-cell--neutral",
                      tone === "weak" && "bridge-heatmap-cell--weak",
                    )}
                  >
                    <p
                      className={cn(
                        "font-mono font-semibold tracking-tight",
                        "text-sm leading-tight sm:text-xs",
                      )}
                    >
                      {captainCoinTicker(cell.symbol)}
                    </p>
                    <p
                      className={cn(
                        "font-mono font-semibold tabular-nums leading-none",
                        isPreview ? "mt-1 text-base" : "mt-1.5 text-lg",
                        scoreTextColor(cell.score),
                      )}
                    >
                      {Math.round(cell.score)}
                    </p>
                    <p
                      className={cn(
                        "font-mono tabular-nums text-muted-foreground",
                        isPreview
                          ? "captain-type-meta mt-1"
                          : "captain-type-meta mt-2",
                      )}
                    >
                      {isPreview
                        ? formatPercentPoints(cell.weightPct, formatLocale, 0)
                        : copy.charts.weightSuffix(
                            formatPctPoints(cell.weightPct, formatLocale),
                          )}
                    </p>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {copy.charts.noScoredHoldings}
            </p>
          )}
        </section>
      ) : null}
    </div>
  );
}
