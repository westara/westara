/**
 * Live Holdings freshness for the page H1 meta.
 * FleetPageClient publishes row marks; FleetLiveMarketFreshness reads them
 * so the header cannot stay on the SSR snapshot after a listing save.
 */

import { useSyncExternalStore } from "react";
import type { FleetActiveFxPair } from "@/lib/captain/fleet/fleet-fx-pairs-shared";
import type { FxRateInfoMap } from "@/lib/captain/fx/fx-shared";
import type { MarketFreshnessSummary } from "@/lib/captain/pricing/market-freshness-copy-shared";
import { createKeyedObjectSnapshotCache } from "@/lib/react/sync-external-store-shared";

export type FleetPageFreshnessSnapshot = {
  summary: MarketFreshnessSummary;
  fxPairs: FleetActiveFxPair[];
  /** Own source per currency; ECB notes and stale lines read this. */
  fxRateInfo: FxRateInfoMap;
};

const EMPTY: FleetPageFreshnessSnapshot | null = null;

let current: FleetPageFreshnessSnapshot | null = EMPTY;
const listeners = new Set<() => void>();

function keyOf(value: FleetPageFreshnessSnapshot | null): string {
  if (!value) return "idle";
  return [
    value.summary.needsFeedCount,
    value.summary.pricesAsOf ?? "",
    value.summary.priceClockLabel ?? "",
    value.summary.priceRelativeLabel ?? "",
    value.summary.detailTitle,
    JSON.stringify(value.fxRateInfo),
    value.summary.metaSegments.join("|"),
    value.fxPairs
      .map(
        (pair) =>
          `${pair.native}:${pair.rate}:${pair.kind}:${pair.marketValue}`,
      )
      .join("|"),
  ].join("·");
}

const cache = createKeyedObjectSnapshotCache<FleetPageFreshnessSnapshot | null>(
  () => current,
  keyOf,
  EMPTY,
);

function emit(): void {
  for (const listener of listeners) listener();
}

export function publishFleetPageFreshness(
  summary: MarketFreshnessSummary,
  fxPairs: readonly FleetActiveFxPair[] = [],
  fxRateInfo: FxRateInfoMap = {},
): void {
  current = cache.remember({ summary, fxPairs: [...fxPairs], fxRateInfo });
  emit();
}

export function resetFleetPageFreshness(): void {
  current = EMPTY;
  cache.resetForTests();
  emit();
}

export function subscribeFleetPageFreshness(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useFleetPageFreshness(): FleetPageFreshnessSnapshot | null {
  return useSyncExternalStore(
    subscribeFleetPageFreshness,
    cache.getClientSnapshot,
    cache.getServerSnapshot,
  );
}
