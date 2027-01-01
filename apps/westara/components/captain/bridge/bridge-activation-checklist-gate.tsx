"use client";

import { BridgeActivationChecklist } from "@/components/captain/bridge/bridge-activation-checklist";
import type {
  ActivationFeatureAccess,
  ActivationStepId,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import type { SetupCardStatus } from "@/lib/captain/bridge/bridge-preview-cards-shared";
import type { FamilyWealthOnboardingSnapshot } from "@/lib/captain/core/family-wealth-onboarding-shared";
import { useBridgeMorningStory } from "@/providers/bridge-morning-story-provider";

type BridgeActivationChecklistGateProps = {
  snapshot: FamilyWealthOnboardingSnapshot;
  /** SSR plan gates. The setup-progress fetch overrides them when it arrives. */
  features?: ActivationFeatureAccess;
  /** Another card on the page asks first. */
  quietCta?: boolean;
  /** The dashboard has no cards yet: open steps take its first slot. */
  emptyDashboard?: boolean;
  /** The step that fills this dashboard; it opens first. */
  leadStep?: ActivationStepId;
  onStatus?: (status: SetupCardStatus) => void;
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
  emptyDashboard,
  leadStep,
  onStatus,
}: BridgeActivationChecklistGateProps) {
  const { signals } = useBridgeMorningStory();
  return (
    <BridgeActivationChecklist
      snapshot={snapshot}
      features={features}
      visible={signals.activationChecklist}
      quietCta={quietCta}
      emptyDashboard={emptyDashboard}
      leadStep={leadStep}
      onStatus={onStatus}
    />
  );
}
