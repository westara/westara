"use client";

import { BridgeNotesPrompt } from "@/components/captain/bridge/bridge-notes-prompt";
import { BridgeSetupEmptyNudge } from "@/components/captain/bridge/bridge-setup-empty-nudge";
import { BridgeTrackingCompleteness } from "@/components/captain/bridge/bridge-tracking-completeness";
import type { ActivationFeatureAccess } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import type { FamilyWealthOnboardingSnapshot } from "@/lib/captain/core/family-wealth-onboarding-shared";
import { useBridgeMorningStory } from "@/providers/bridge-morning-story-provider";

type BridgeSignalsPanelProps = {
  onboardingSnapshot: FamilyWealthOnboardingSnapshot;
  /** SSR plan gates for invite / Open Banking locks (avoids unlock flash). */
  activationFeatures?: ActivationFeatureAccess;
  /** Empty Overview when setup dismissed with no data. */
  hasFleetData?: boolean;
  hasHouseholdOverview?: boolean;
};

/** Signals beside Einrichten. */
export function BridgeSignalsPanel({
  onboardingSnapshot,
  activationFeatures,
  hasFleetData = false,
  hasHouseholdOverview = false,
}: BridgeSignalsPanelProps) {
  const { signals } = useBridgeMorningStory();

  return (
    <>
      <BridgeSetupEmptyNudge
        snapshot={onboardingSnapshot}
        features={activationFeatures}
        hasFleetData={hasFleetData}
        hasHouseholdOverview={hasHouseholdOverview}
      />
      <BridgeTrackingCompleteness
        snapshot={onboardingSnapshot}
        visible={signals.trackingCompleteness}
      />
      <BridgeNotesPrompt visible={!signals.activationChecklist} />
    </>
  );
}
