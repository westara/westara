"use client";

import { useMemo } from "react";

import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  type FleetActiveFxPair,
  formatActiveFxPairParts,
  joinFxMetaLine,
  presentActiveFxPairs,
} from "@/lib/captain/fleet/fleet-fx-pairs-shared";

const EMPTY_PAIRS: FleetActiveFxPair[] = [];

export function useFleetFxPairLines(
  pairs: readonly FleetActiveFxPair[] = EMPTY_PAIRS,
  baseCurrency: string,
) {
  const fleetCopy = useFleetCopy();
  const formatLocale = useFormatLocale();

  return useMemo(() => {
    const { visible, overflowCount } = presentActiveFxPairs([...pairs]);
    const toRateLines = (list: readonly FleetActiveFxPair[]) =>
      list.map((pair) => {
        const parts = formatActiveFxPairParts(pair, baseCurrency, formatLocale);
        return fleetCopy.fxTooltip.rateLine(
          parts.native,
          parts.rateLabel,
          parts.base,
        );
      });
    const overflowLabel =
      overflowCount > 0 ? fleetCopy.fxTooltip.more(overflowCount) : null;
    const visibleLines = toRateLines(visible);
    const rateLine = joinFxMetaLine(visibleLines, overflowLabel);
    const tooltipLines = toRateLines(pairs);

    return {
      visibleLines,
      overflowLabel,
      rateLine: rateLine || null,
      tooltipLines,
      overflowCount,
      aria: rateLine ? fleetCopy.fxTooltip.pairsAria(rateLine) : null,
    };
  }, [baseCurrency, fleetCopy, formatLocale, pairs]);
}
