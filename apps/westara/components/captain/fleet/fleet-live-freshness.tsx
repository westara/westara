"use client";

import { FxReferenceNote } from "@/components/captain/fleet/fx-reference-note";
import { MarketFreshnessMeta } from "@/components/captain/market-freshness-meta";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFleetFxPairLines } from "@/hooks/use-fleet-fx-pair-lines";
import type { FleetActiveFxPair } from "@/lib/captain/fleet/fleet-fx-pairs-shared";
import { useFleetPageFreshness } from "@/lib/captain/fleet/fleet-page-freshness-store";
import { summarizeDisplayedFxPairs } from "@/lib/captain/fleet/market-value-fx-shared";
import type { MarketFreshnessSummary } from "@/lib/captain/pricing/market-freshness-shared";

const EMPTY_FX_PAIRS: FleetActiveFxPair[] = [];

type FleetLiveMarketFreshnessProps = {
  initialSummary: MarketFreshnessSummary;
  initialFxPairs?: readonly FleetActiveFxPair[];
  baseCurrency: string;
  /** Trailing ` · ` before a bank Holen segment on the same H1 line. */
  trailingSep?: boolean;
};

/**
 * Holdings H1 meta — prefers live rows published by FleetPageClient.
 * Rates stay in the sync-chip panel. A tooltip on FX cannot open from inside that tip.
 */
export function FleetLiveMarketFreshness({
  initialSummary,
  initialFxPairs = EMPTY_FX_PAIRS,
  baseCurrency,
  trailingSep = false,
}: FleetLiveMarketFreshnessProps) {
  const live = useFleetPageFreshness();
  const summary = live?.summary ?? initialSummary;
  const fxPairs = live?.fxPairs ?? initialFxPairs;
  const fleetCopy = useFleetCopy();
  const pairLines = useFleetFxPairLines(fxPairs, baseCurrency);
  const fxNotes = summarizeDisplayedFxPairs(
    fxPairs,
    live?.fxRateInfo,
    summary.fxStale,
  );

  const fxRates =
    pairLines.tooltipLines.length > 0 ? (
      <div className="space-y-0.5" data-testid="fleet-fx-rates">
        {pairLines.tooltipLines.map((line) => (
          <p
            key={line}
            className="font-mono text-sm tabular-nums text-foreground"
          >
            {line}
          </p>
        ))}
        {fxNotes.ecbDates.map((date) => (
          <p key={date}>
            <FxReferenceNote date={date} />
          </p>
        ))}
        {fxNotes.showStale ? (
          <p className="captain-type-meta text-amber-700 dark:text-amber-400">
            {fleetCopy.fxTooltip.stale}
            {summary.fxLabel
              ? ` · ${fleetCopy.fxTooltip.asOf(summary.fxLabel)}`
              : null}
          </p>
        ) : summary.fxLabel ? (
          <p className="captain-type-meta text-muted-foreground">
            {fleetCopy.fxTooltip.asOf(summary.fxLabel)}
          </p>
        ) : null}
      </div>
    ) : null;

  return (
    <span className="flex min-w-0 max-w-full flex-col items-start gap-1">
      <MarketFreshnessMeta
        summary={summary}
        density="chrome"
        inline
        embedded
        trailingSep={trailingSep}
      />
      {fxRates}
    </span>
  );
}
