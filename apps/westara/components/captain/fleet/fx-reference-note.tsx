"use client";

import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useFleetPageFreshness } from "@/lib/captain/fleet/fleet-page-freshness-store";
import { formatFxReferenceDate } from "@/lib/captain/fleet/market-value-fx-shared";
import type { FxRateInfoMap } from "@/lib/captain/fx/fx-shared";
import { cn } from "@/lib/utils";

/** Per-currency FX sources published by the Fleet page, or null before publish. */
export function useFxRateInfoMap(): FxRateInfoMap | null {
  return useFleetPageFreshness()?.fxRateInfo ?? null;
}

type FxReferenceNoteProps = {
  /** ISO observation date; renders nothing when absent. */
  date: string | null | undefined;
  className?: string;
};

/**
 * Label for the ECB euro reference rate (a daily statistic, not a live tick),
 * with the required attribution.
 */
export function FxReferenceNote({ date, className }: FxReferenceNoteProps) {
  const fleetCopy = useFleetCopy();
  const formatLocale = useFormatLocale();
  const label = formatFxReferenceDate(date, formatLocale);
  if (!label) return null;
  return (
    <span
      data-testid="fx-reference-note"
      className={cn("captain-type-meta text-muted-foreground", className)}
    >
      {fleetCopy.fxTooltip.ecbReference(label)}.{" "}
      {fleetCopy.fxTooltip.ecbAttribution}
    </span>
  );
}
