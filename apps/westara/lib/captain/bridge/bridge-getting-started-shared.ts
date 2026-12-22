/** First-visit Bridge checklist — post-onboarding activation. */

import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";

export const BRIDGE_GETTING_STARTED_DISMISSED_KEY =
  "captain.bridge.getting-started.dismissed";

export const BRIDGE_GETTING_STARTED_CHANGE_EVENT =
  "captain-bridge-getting-started-change";

export type BridgeGettingStartedStep = {
  id: string;
  title: string;
  description: string;
  href?: string;
};

export function buildBridgeGettingStartedSteps(
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
): BridgeGettingStartedStep[] {
  return [
    {
      id: "briefing",
      title: copy.gettingStartedStepBriefingTitle,
      description: copy.gettingStartedStepBriefingDesc,
    },
    {
      id: "expense",
      title: copy.gettingStartedStepExpenseTitle,
      description: copy.gettingStartedStepExpenseDesc,
      href: "/budget/spend",
    },
    {
      id: "insights",
      title: copy.gettingStartedStepInsightsTitle,
      description: copy.gettingStartedStepInsightsDesc,
    },
  ];
}

const RECENT_ONBOARDING_MS = 14 * 24 * 60 * 60 * 1000;

export function isRecentOnboarding(
  completedAt: string | null | undefined,
  withinMs = RECENT_ONBOARDING_MS,
): boolean {
  if (!completedAt) return false;
  const at = new Date(completedAt).getTime();
  if (Number.isNaN(at)) return false;
  const elapsed = Date.now() - at;
  return elapsed >= 0 && elapsed < withinMs;
}

export function readBridgeGettingStartedDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.localStorage.getItem(BRIDGE_GETTING_STARTED_DISMISSED_KEY) === "1"
    );
  } catch {
    return false;
  }
}

export function dismissBridgeGettingStarted(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BRIDGE_GETTING_STARTED_DISMISSED_KEY, "1");
    window.dispatchEvent(new Event(BRIDGE_GETTING_STARTED_CHANGE_EVENT));
  } catch {
    // Private browsing — ignore.
  }
}

export function subscribeBridgeGettingStarted(
  onChange: () => void,
): () => void {
  const handler = () => onChange();
  window.addEventListener(BRIDGE_GETTING_STARTED_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(BRIDGE_GETTING_STARTED_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}
