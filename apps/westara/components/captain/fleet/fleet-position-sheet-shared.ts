import type { useFleetCopy } from "@/hooks/use-fleet-copy";
import type { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import type { useLogbookCopy } from "@/hooks/use-logbook-copy";
import type { PositionSheetData } from "@/lib/captain/fleet/fleet-position-shared";
import type { FleetMomentum, FleetRow } from "@/lib/captain/fleet/fleet-shared";
import type { IndicatorSeriesPoint } from "@/lib/captain/radar/indicator-series";

export type FleetPositionSheetFleetCopy = ReturnType<typeof useFleetCopy>;
export type FleetPositionSheetLogbookCopy = ReturnType<typeof useLogbookCopy>;
export type FleetPositionSheetBaseMoney = ReturnType<typeof useFormatBaseMoney>;
export type FleetPositionReconcileHint = ReturnType<
  FleetPositionSheetFleetCopy["reconcileQuantityHint"]
>;

export type FleetPositionSheetProps = {
  row: FleetRow | null;
  data: PositionSheetData | null;
  open: boolean;
  loading?: boolean;
  baseCurrency: string;
  fxAsOf?: string | null;
  fxStale?: boolean;
  onOpenChange: (open: boolean) => void;
  onConfigureFeed?: (row: FleetRow) => void;
  onHoldingUpdated?: (holding: FleetRow) => void;
  /** Name column asked this open to focus Anzeigename. */
  focusName?: boolean;
  focusNameNonce?: number;
  onRebuildFromLogbook?: () => void | Promise<void>;
  onExtendHistory?: () => void | Promise<void>;
  extendingHistory?: boolean;
  rebuilding?: boolean;
};

export const BTN_OUTLINE =
  "captain-button captain-button-outline captain-focus-ring h-10 min-h-10 gap-2 px-4";

/** Quiet header action — 44px visible well on phones; denser ghost at md+. */
export const HEADER_ICON_BTN =
  "captain-focus-ring captain-touch inline-flex size-11 min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full bg-muted/45 text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground md:size-10 md:min-h-10 md:min-w-10 md:bg-transparent";

export function latestIndicatorPoint(
  series: IndicatorSeriesPoint[] | undefined,
): IndicatorSeriesPoint | null {
  if (!series?.length) return null;
  for (let i = series.length - 1; i >= 0; i -= 1) {
    const point = series[i];
    if (point) return point;
  }
  return null;
}

export function resolvePositionMomentum(
  stored: FleetMomentum,
  latest: IndicatorSeriesPoint | null,
): FleetMomentum {
  return {
    score: stored.score,
    signal: stored.signal,
    rsi14: stored.rsi14 ?? latest?.rsi14 ?? null,
    macd: stored.macd ?? latest?.macd ?? null,
    macdSignal: stored.macdSignal ?? latest?.macdSignal ?? null,
    strength52w: stored.strength52w,
  };
}
