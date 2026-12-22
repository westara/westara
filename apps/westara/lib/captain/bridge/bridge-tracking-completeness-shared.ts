/** Slim Bridge tracking completeness strip — focus-aware, quiet when complete. */

import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { DEFAULT_CAPTAIN_FOCUS } from "@/lib/captain/core/captain-focus-shared";
import type { FamilyWealthOnboardingSnapshot } from "@/lib/captain/core/family-wealth-onboarding-shared";
import { buildTrackingCompleteness } from "@/lib/captain/core/progress-shared";

export const BRIDGE_TRACKING_COMPLETENESS_DISMISSED_KEY =
  "captain.bridge.tracking-completeness.dismissed";

export const BRIDGE_TRACKING_COMPLETENESS_CHANGE_EVENT =
  "captain-bridge-tracking-completeness-change";

export function readBridgeTrackingCompletenessDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.localStorage.getItem(
        BRIDGE_TRACKING_COMPLETENESS_DISMISSED_KEY,
      ) === "1"
    );
  } catch {
    return false;
  }
}

export function dismissBridgeTrackingCompleteness(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      BRIDGE_TRACKING_COMPLETENESS_DISMISSED_KEY,
      "1",
    );
    window.dispatchEvent(new Event(BRIDGE_TRACKING_COMPLETENESS_CHANGE_EVENT));
  } catch {
    // Private browsing — ignore.
  }
}

export function subscribeBridgeTrackingCompleteness(
  onChange: () => void,
): () => void {
  const handler = () => onChange();
  window.addEventListener(BRIDGE_TRACKING_COMPLETENESS_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(
      BRIDGE_TRACKING_COMPLETENESS_CHANGE_EVENT,
      handler,
    );
    window.removeEventListener("storage", handler);
  };
}

export type ShouldShowBridgeTrackingCompletenessInput = {
  snapshot: FamilyWealthOnboardingSnapshot;
  focus?: CaptainFocus;
  onboardingVisible: boolean;
  gettingStartedVisible?: boolean;
  dismissed?: boolean;
};

export function shouldShowBridgeTrackingCompleteness(
  input: ShouldShowBridgeTrackingCompletenessInput,
): boolean {
  if (input.dismissed) return false;
  if (input.onboardingVisible) return false;
  if (input.gettingStartedVisible) return false;

  const completeness = buildTrackingCompleteness(
    input.snapshot,
    input.focus ?? DEFAULT_CAPTAIN_FOCUS,
  );
  return completeness.percent < 100;
}
