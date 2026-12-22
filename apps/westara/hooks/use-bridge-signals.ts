"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { ActivationFeatureAccess } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import { BRIDGE_ACTIVATION_CHANGE_EVENT } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  type BridgeSignalsVisibility,
  getBridgeSignalsServerSnapshot,
  getBridgeSignalsVisibilityClientSnapshot,
  readBridgeSignalsDismissState,
} from "@/lib/captain/bridge/bridge-signals-shared";
import { BRIDGE_TRACKING_COMPLETENESS_CHANGE_EVENT } from "@/lib/captain/bridge/bridge-tracking-completeness-shared";
import { FIRST_NET_WORTH_CHANGE_EVENT } from "@/lib/captain/bridge/first-net-worth-client-shared";
import type { FirstNetWorthFacts } from "@/lib/captain/bridge/first-net-worth-progress-shared";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import {
  FAMILY_WEALTH_ONBOARDING_CHANGE_EVENT,
  type FamilyWealthOnboardingSnapshot,
} from "@/lib/captain/core/family-wealth-onboarding-shared";

export type UseBridgeSignalsInput = {
  captainFocus?: CaptainFocus;
  onboardingSnapshot: FamilyWealthOnboardingSnapshot;
  features?: ActivationFeatureAccess;
  firstNetWorthFacts?: FirstNetWorthFacts;
};

function subscribeBridgeSignals(onStoreChange: () => void): () => void {
  const handler = () => onStoreChange();
  const events = [
    FAMILY_WEALTH_ONBOARDING_CHANGE_EVENT,
    BRIDGE_ACTIVATION_CHANGE_EVENT,
    BRIDGE_TRACKING_COMPLETENESS_CHANGE_EVENT,
    FIRST_NET_WORTH_CHANGE_EVENT,
  ] as const;

  for (const event of events) {
    window.addEventListener(event, handler);
  }

  return () => {
    for (const event of events) {
      window.removeEventListener(event, handler);
    }
  };
}

export function useBridgeSignals(
  input: UseBridgeSignalsInput,
): BridgeSignalsVisibility {
  const subscribe = useCallback(
    (onStoreChange: () => void) => subscribeBridgeSignals(onStoreChange),
    [],
  );

  const getSnapshot = useCallback(
    () =>
      getBridgeSignalsVisibilityClientSnapshot({
        captainFocus: input.captainFocus,
        onboardingSnapshot: input.onboardingSnapshot,
        features: input.features,
        firstNetWorthFacts: input.firstNetWorthFacts,
        dismiss: readBridgeSignalsDismissState(),
      }),
    [input],
  );

  // Must return module singletons (see getBridgeSignalsServerSnapshot) — never
  // an inline object. Stable callback identity is secondary; Object.is is not.
  const getServerSnapshot = useCallback(
    () =>
      getBridgeSignalsServerSnapshot({
        captainFocus: input.captainFocus,
        onboardingSnapshot: input.onboardingSnapshot,
      }),
    [input.captainFocus, input.onboardingSnapshot],
  );

  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
