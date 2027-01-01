"use client";

import type { CSSProperties } from "react";
import { Cell, Pie, PieChart } from "recharts";

import {
  heatmapTone,
  type PieSlice,
  pieCellFill,
  scoreTextColor,
} from "@/components/captain/bridge/bridge-charts-helpers";
import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { type ChartConfig, ChartContainer } from "@/components/ui/chart";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { allocationDonutPaddingAngle } from "@/lib/captain/bridge/bridge-allocation-fills-shared";
import type { BridgeHeatmapCell } from "@/lib/captain/bridge/bridge-shared";
import { captainCoinTicker } from "@/lib/captain/bridge/treasury-shared";
import {
  formatPctPoints,
  formatPercentPoints,
} from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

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

export function BridgeAllocationDonut({
  chartDims,
  donutEmpty,
  pieConfig,
  donutAria,
  isPreview,
  showHoldings,
  pieData,
  pieAnimate,
  dashboardLean,
  activeSlice,
  activeSliceKey,
  activeValueText,
  activePctText,
  maskProductAmounts,
  prefersReducedMotion,
  centerCount,
  centerAumLabel,
  aumCenterLabel,
  onSelectSliceKey,
  onOpenHref,
}: {
  chartDims: { size: number; inner: number; outer: number };
  donutEmpty: boolean;
  pieConfig: ChartConfig;
  donutAria: string;
  isPreview: boolean;
  showHoldings: boolean;
  pieData: PieSlice[];
  pieAnimate: boolean;
  dashboardLean: boolean;
  activeSlice: PieSlice | null;
  activeSliceKey: string | null;
  activeValueText: string | null;
  activePctText: string | null;
  maskProductAmounts: boolean;
  prefersReducedMotion: boolean;
  centerCount: { value: string | number; label: string } | null;
  centerAumLabel: string;
  aumCenterLabel: string;
  onSelectSliceKey: (key: string | null) => void;
  onOpenHref: (href: string) => void;
}) {
  return (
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
        <AllocationGhostRing inner={chartDims.inner} outer={chartDims.outer} />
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
              stroke={isPreview ? "var(--card)" : "var(--background)"}
              paddingAngle={allocationDonutPaddingAngle(chartDims.outer, 2)}
              isAnimationActive={pieAnimate}
              animationBegin={0}
              /** Recharts default is ~1500ms — keep the pre-refactor calm grow-in. */
              animationDuration={1500}
              animationEasing="ease"
              onMouseEnter={(_, index) => {
                if (isPreview) return;
                const key = pieData[index]?.key;
                if (key) onSelectSliceKey(key);
              }}
              onClick={(_, index) => {
                if (isPreview) return;
                const slice = pieData[index];
                if (!slice) return;
                if (slice.href) {
                  onOpenHref(slice.href);
                  return;
                }
                onSelectSliceKey(
                  activeSliceKey === slice.key ? null : slice.key,
                );
              }}
            >
              {pieData.map((entry) => {
                const dimmed =
                  activeSlice != null && activeSlice.key !== entry.key;
                return (
                  <Cell
                    key={entry.key}
                    fill={dashboardLean ? entry.fill : pieCellFill(entry)}
                    style={{
                      opacity: dimmed ? 0.38 : 1,
                      cursor: !isPreview && entry.href ? "pointer" : undefined,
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
      !dashboardLean &&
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
            <FormattedAmount text={activeValueText} announce={false} />
          )}
          <span className="bridge-net-worth-trend__hover-sep">·</span>
          {maskProductAmounts ? (
            <span className="bridge-allocation-legend-mask">•••</span>
          ) : (
            <FormattedAmount text={activePctText} announce={false} />
          )}
        </span>
      ) : null}
      {dashboardLean && centerCount != null ? (
        activeSlice && activeValueText != null && activePctText != null ? (
          <div
            className="bridge-allocation-center bridge-allocation-center--count bridge-allocation-center--active"
            aria-hidden
          >
            <span className="bridge-allocation-center__active-name text-muted-foreground">
              {activeSlice.legendLabel ?? activeSlice.label}
            </span>
            <span className="bridge-allocation-center__active-pct font-mono tabular-nums">
              {maskProductAmounts ? (
                <span className="bridge-allocation-legend-mask">•••</span>
              ) : (
                <FormattedAmount text={activePctText} announce={false} />
              )}
            </span>
            <span className="bridge-allocation-center__active-val font-mono tabular-nums">
              {maskProductAmounts ? (
                <BridgePrivacyDots text={activeValueText} />
              ) : (
                <FormattedAmount text={activeValueText} announce={false} />
              )}
            </span>
          </div>
        ) : (
          // The total is the hero's: the ring says what it holds.
          <div className="bridge-allocation-center bridge-allocation-center--count">
            <span className="bridge-allocation-center__count font-mono tabular-nums">
              {centerCount.value}
            </span>
            <span className="bridge-allocation-center__label text-muted-foreground">
              {centerCount.label}
            </span>
          </div>
        )
      ) : (
        <div className="bridge-allocation-center">
          <span className="bridge-allocation-center__label captain-type-label text-muted-foreground">
            {aumCenterLabel}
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
  );
}

export function BridgeHeatmapPanel({
  heatmap,
  isPreview,
  formatLocale,
  title,
  subtitle,
  noScoredHoldings,
  weightSuffix,
}: {
  heatmap: BridgeHeatmapCell[];
  isPreview: boolean;
  formatLocale: string;
  title: string;
  subtitle: string;
  noScoredHoldings: string;
  weightSuffix: (pct: string) => string;
}) {
  return (
    <section className={cn("bridge-panel space-y-5", isPreview && "space-y-3")}>
      <div>
        <p className="bridge-section-label">{title}</p>
        <p
          className={cn(
            "captain-type-meta mt-1 text-muted-foreground",
            isPreview && "bridge-heatmap-subtitle",
          )}
        >
          {subtitle}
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
                    : weightSuffix(
                        formatPctPoints(cell.weightPct, formatLocale),
                      )}
                </p>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{noScoredHoldings}</p>
      )}
    </section>
  );
}
