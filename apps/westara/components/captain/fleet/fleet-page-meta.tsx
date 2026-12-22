"use client";

import { useRouter, useSearchParams } from "next/navigation";

import { BankAisActualsWhisper } from "@/components/captain/bank-ais/bank-ais-actuals-whisper";
import { CaptainPageSyncChip } from "@/components/captain/captain-page-sync-chip";
import { FleetLiveMarketFreshness } from "@/components/captain/fleet/fleet-live-freshness";
import { bankAisFleetWhisperSurface } from "@/lib/captain/fleet/fleet-bank-ais-whisper-shared";
import type { FleetActiveFxPair } from "@/lib/captain/fleet/fleet-fx-pairs-shared";
import { useFleetPageFreshness } from "@/lib/captain/fleet/fleet-page-freshness-store";
import { parseFleetViewMode } from "@/lib/captain/fleet/fleet-shared";
import type { MarketFreshnessSummary } from "@/lib/captain/pricing/market-freshness-shared";

type FleetPageMetaProps = {
  showFreshness: boolean;
  initialSummary: MarketFreshnessSummary;
  initialFxPairs?: readonly FleetActiveFxPair[];
  baseCurrency: string;
};

function FleetFreshnessChip({
  initialSummary,
  initialFxPairs,
  baseCurrency,
}: Omit<FleetPageMetaProps, "showFreshness">) {
  const live = useFleetPageFreshness();
  const summary = live?.summary ?? initialSummary;
  const label = summary.metaChromeSegments.filter(Boolean).join(" · ");
  if (!label) return null;
  const tone = summary.needsFeedCount > 0 || summary.fxStale ? "warn" : "ok";

  return (
    <CaptainPageSyncChip
      label={label}
      detailLabel={summary.detailTitle || label}
      tone={tone}
      detail={
        <FleetLiveMarketFreshness
          initialSummary={initialSummary}
          initialFxPairs={initialFxPairs}
          baseCurrency={baseCurrency}
        />
      }
    />
  );
}

/** Header sync chip: short book label, prices and banks in the detail. */
export function FleetPageMeta({
  showFreshness,
  initialSummary,
  initialFxPairs,
  baseCurrency,
}: FleetPageMetaProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const surface = bankAisFleetWhisperSurface(
    parseFleetViewMode(searchParams.toString()),
  );

  if (!showFreshness && !surface) return null;

  const freshness = showFreshness ? (
    <FleetLiveMarketFreshness
      initialSummary={initialSummary}
      initialFxPairs={initialFxPairs}
      baseCurrency={baseCurrency}
    />
  ) : null;
  const freshnessChip = showFreshness ? (
    <FleetFreshnessChip
      initialSummary={initialSummary}
      initialFxPairs={initialFxPairs}
      baseCurrency={baseCurrency}
    />
  ) : null;

  if (!surface) return freshnessChip;

  return (
    <BankAisActualsWhisper
      surface={surface}
      density="chip"
      tooltipLead={freshness}
      emptyFallback={freshnessChip}
      onSynced={() => {
        router.refresh();
      }}
    />
  );
}
