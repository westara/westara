"use client";

import { BridgeActivationChecklist } from "@/components/captain/bridge/bridge-activation-checklist";
import type { ActivationFeatureAccess } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import type { FamilyWealthOnboardingSnapshot } from "@/lib/captain/core/family-wealth-onboarding-shared";
import { useBridgeMorningStory } from "@/providers/bridge-morning-story-provider";

type BridgeActivationChecklistGateProps = {
  snapshot: FamilyWealthOnboardingSnapshot;
  /** SSR plan gates. The setup-progress fetch overrides them when it arrives. */
  features?: ActivationFeatureAccess;
  /** Another card on the page asks first. */
  quietCta?: boolean;
};

/**
 * Einrichten slot. The bridge page owns the Suspense around this gate so
 * `useSearchParams` hydrates in one place. A Suspense inside the signals
 * panel kept a hidden second `#bridge-getting-started`.
 */
export function BridgeActivationChecklistGate({
  snapshot,
  features,
  quietCta,
}: BridgeActivationChecklistGateProps) {
  const { signals } = useBridgeMorningStory();
  return (
    <BridgeActivationChecklist
      snapshot={snapshot}
      features={features}
      visible={signals.activationChecklist}
      quietCta={quietCta}
    />
  );
}
