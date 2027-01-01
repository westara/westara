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
  /** Nothing on this dashboard yet: the preview cards name the first steps. */
  emptyDashboard?: boolean;
};

/** Signals beside Einrichten. */
export function BridgeSignalsPanel({
  onboardingSnapshot,
  activationFeatures,
  hasFleetData = false,
  hasHouseholdOverview = false,
  emptyDashboard = false,
}: BridgeSignalsPanelProps) {
  const { signals } = useBridgeMorningStory();

  if (emptyDashboard) return null;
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
    </>
  );
}

/**
 * Notes by e-mail, last on both dashboards (2026-12-25): it asks for
 * something, so the captain's own figures come first.
 */
export function BridgeNotesSlot() {
  const { signals } = useBridgeMorningStory();
  return <BridgeNotesPrompt visible={signals.notesPrompt} />;
}
