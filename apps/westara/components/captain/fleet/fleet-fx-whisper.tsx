"use client";

import {
  FxReferenceNote,
  useFxRateInfoMap,
} from "@/components/captain/fleet/fx-reference-note";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import { useFleetFxPairLines } from "@/hooks/use-fleet-fx-pair-lines";
import type { FleetActiveFxPair } from "@/lib/captain/fleet/fleet-fx-pairs-shared";
import { summarizeDisplayedFxPairs } from "@/lib/captain/fleet/market-value-fx-shared";
import { cn } from "@/lib/utils";

type FleetFxWhisperProps = {
  pairs: readonly FleetActiveFxPair[];
  baseCurrency: string;
  stale?: boolean;
  className?: string;
};

/** Quiet live-rate line for section chrome, single-view tops, and expanded AUM. */
export function FleetFxWhisper({
  pairs,
  baseCurrency,
  stale = false,
  className,
}: FleetFxWhisperProps) {
  const { visibleLines: parts, overflowLabel } = useFleetFxPairLines(
    pairs,
    baseCurrency,
  );
  const rateInfo = useFxRateInfoMap();
  const { ecbDates } = summarizeDisplayedFxPairs(pairs, rateInfo, stale);
  if (parts.length === 0 && !overflowLabel) return null;

  return (
    <p
      data-testid="fleet-fx-whisper"
      className={cn(
        "captain-type-chrome flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1 font-mono",
        stale
          ? "text-amber-700/80 dark:text-amber-400/80"
          : "text-muted-foreground/90",
        className,
      )}
    >
      {parts.map((part, index) => (
        <span
          key={part}
          className="inline-flex items-baseline gap-x-2 whitespace-nowrap"
        >
          {index > 0 ? (
            <span className="text-border/80" aria-hidden>
              ·
            </span>
          ) : null}
          <FormattedNumericText text={part} />
        </span>
      ))}
      {overflowLabel ? (
        <span className="inline-flex items-baseline gap-x-2">
          {parts.length > 0 ? (
            <span className="text-border/80" aria-hidden>
              ·
            </span>
          ) : null}
          <span>{overflowLabel}</span>
        </span>
      ) : null}
      {ecbDates.map((date) => (
        <span key={date} className="inline-flex items-baseline gap-x-2">
          <span className="text-border/80" aria-hidden>
            ·
          </span>
          <FxReferenceNote date={date} />
        </span>
      ))}
    </p>
  );
}
