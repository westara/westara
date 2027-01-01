"use client";

import type { ChartConfig } from "@/components/ui/chart";
import type { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { BRIDGE_HOLDING_KIND_FILL } from "@/lib/captain/bridge/bridge-allocation-fills-shared";
import {
  cashCodeFromAllocationKey,
  formatHoldingLegendLabel,
} from "@/lib/captain/bridge/bridge-allocation-legend-shared";
import type { BridgeAllocationHoldingRow } from "@/lib/captain/bridge/bridge-shared";
import {
  BRIDGE_ALLOCATION_CHART_CONFIG,
  cashCurrencyChartTheme,
  chartColorCssKey,
} from "@/lib/captain/core/chart-colors-shared";
import { CAPTAIN_STATUS_POSITIVE_TEXT } from "@/lib/captain/core/ui-classes-shared";

export const chartConfig = BRIDGE_ALLOCATION_CHART_CONFIG satisfies ChartConfig;

export function heatmapTone(score: number): "strong" | "neutral" | "weak" {
  if (score >= 70) return "strong";
  if (score >= 50) return "neutral";
  return "weak";
}

export function scoreTextColor(score: number) {
  if (score >= 70) return CAPTAIN_STATUS_POSITIVE_TEXT;
  if (score >= 50) return "captain-text-gold";
  return "captain-text-crimson";
}

export function holdingDisplayLabel(
  row: BridgeAllocationHoldingRow,
  copy: ReturnType<typeof useBridgeCopy>,
): string {
  if (row.kind === "cash") {
    // Positionen: EUR/cash shows as Bargeld (generic cash word).
    return copy.kpi.cash;
  }
  if (row.kind === "other") {
    return row.otherCount != null && row.otherCount > 0
      ? copy.charts.holdingsOther(row.otherCount)
      : copy.charts.holdingsOtherFallback;
  }
  if (row.kind === "btc") {
    return formatHoldingLegendLabel(
      row.symbol,
      row.name ?? copy.charts.sliceLabel("bitcoin"),
    );
  }
  if (row.kind === "xbt") {
    return formatHoldingLegendLabel(
      row.symbol,
      row.name ?? copy.charts.sliceLabel("xbt"),
    );
  }
  return formatHoldingLegendLabel(row.symbol, row.name);
}

export function holdingFill(
  row: BridgeAllocationHoldingRow,
  equityFills: Map<string, string>,
): string {
  if (row.kind === "cash") {
    const code = cashCodeFromAllocationKey(row.key);
    // Light fallback; live Cell uses themed CSS vars when possible.
    if (code) return cashCurrencyChartTheme(code).theme.light;
    return BRIDGE_HOLDING_KIND_FILL.cash;
  }
  if (row.kind === "btc" || row.kind === "xbt" || row.kind === "other") {
    return BRIDGE_HOLDING_KIND_FILL[row.kind];
  }
  return equityFills.get(row.key) ?? BRIDGE_HOLDING_KIND_FILL.other;
}

/** Vermögen dashboard: the household ring's gold shades by rank, the rest grey. */
export function allocationGoldFill(index: number, isRest: boolean): string {
  if (isRest) return "var(--alloc-tone-rest)";
  return `var(--alloc-tone-${Math.min(index, 7)})`;
}

/** Resolve pie slice fill: theme CSS var when configured, else static fallback. */
export function pieCellFill(entry: { key: string; fill: string }): string {
  const cssKey = chartColorCssKey(entry.key);
  return `var(--color-${cssKey}, ${entry.fill})`;
}

/** Legend swatch — must track light/dark (outside ChartContainer CSS scope). */
export function legendSwatchColor(
  key: string,
  fallback: string,
  mode: "light" | "dark",
): string {
  const cashCode = cashCodeFromAllocationKey(key);
  if (cashCode) return cashCurrencyChartTheme(cashCode).theme[mode];

  const known =
    BRIDGE_ALLOCATION_CHART_CONFIG[
      key as keyof typeof BRIDGE_ALLOCATION_CHART_CONFIG
    ];
  if (known && "theme" in known && known.theme) {
    return known.theme[mode];
  }
  return fallback;
}

export type PieSlice = {
  key: string;
  /** Full phrase — tooltip, aria, holdings name. */
  label: string;
  /**
   * Compact legend text (categories: US / EU / BTC / EUR · USD).
   * Holdings: ticker only — `legendRest` is the instrument name (hidden on phone).
   */
  legendLabel?: string;
  /** Holdings instrument name after the ticker; omitted when it duplicates the ticker. */
  legendRest?: string;
  value: number;
  pct: number;
  fill: string;
  href?: string | null;
  /** Mono treatment in legend (codes + tickers). */
  monoLabel?: boolean;
  /** Quiet ~7-calendar-day price change (%). Holdings only when sparkline exists. */
  change7dPct?: number | null;
  /** Quiet ~30-session price change (%). Holdings only when sparkline exists. */
  change30dPct?: number | null;
  /** Quiet ~90-calendar-day price change (%). Holdings only when sparkline exists. */
  change90dPct?: number | null;
};
