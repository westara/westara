/** Client-safe Bridge setup-surface visibility (activation + tracking). */

import {
  type ActivationFeatureAccess,
  shouldShowActivationChecklist,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import { getActivationClientState } from "@/lib/captain/bridge/bridge-activation-client-shared";
import {
  readBridgeTrackingCompletenessDismissed,
  shouldShowBridgeTrackingCompleteness,
} from "@/lib/captain/bridge/bridge-tracking-completeness-shared";
import { readFirstNetWorthRecord } from "@/lib/captain/bridge/first-net-worth-client-shared";
import {
  type FirstNetWorthFacts,
  resolveFirstNetWorthCardPhase,
} from "@/lib/captain/bridge/first-net-worth-progress-shared";
import {
  type CaptainFocus,
  DEFAULT_CAPTAIN_FOCUS,
} from "@/lib/captain/core/captain-focus-shared";
import type { FamilyWealthOnboardingSnapshot } from "@/lib/captain/core/family-wealth-onboarding-shared";

export type BridgeSignalsDismissState = {
  trackingCompletenessDismissed: boolean;
};

export function readBridgeSignalsDismissState(): BridgeSignalsDismissState {
  return {
    trackingCompletenessDismissed: readBridgeTrackingCompletenessDismissed(),
  };
}

export type BridgeSignalsVisibilityInput = {
  captainFocus?: CaptainFocus;
  onboardingSnapshot: FamilyWealthOnboardingSnapshot;
  dismiss: BridgeSignalsDismissState;
  features?: ActivationFeatureAccess;
  /** Omitted on older callers. The first-net-worth card then stays off. */
  firstNetWorthFacts?: FirstNetWorthFacts;
};

export type BridgeSignalsVisibility = {
  /**
   * Unified day-0 setup checklist (replaces progressive onboarding +
   * getting-started + tracking bar while incomplete).
   */
  activationChecklist: boolean;
  trackingCompleteness: boolean;
  /** Notes by e-mail: never beside open setup, nor on the first total. */
  notesPrompt: boolean;
};

export function resolveBridgeSignalsVisibility(
  input: BridgeSignalsVisibilityInput,
): BridgeSignalsVisibility {
  const activationState = getActivationClientState();
  const focus = input.captainFocus ?? DEFAULT_CAPTAIN_FOCUS;

  const activationInput = {
    snapshot: input.onboardingSnapshot,
    focus,
    dismissed: activationState.dismissed,
    skipped: activationState.skipped,
    journeyActive: activationState.journeyActive,
    confirmedHouseholdName: activationState.confirmedHouseholdName,
    features: input.features,
    completionSeen: activationState.completionSeen,
    serverPrefsLoaded: activationState.serverPrefsLoaded,
    forceOpen: activationState.forceOpen,
  };
  const firstNetWorthPhase = input.firstNetWorthFacts
    ? resolveFirstNetWorthCardPhase(
        input.firstNetWorthFacts,
        readFirstNetWorthRecord(),
      )
    : "hidden";
  const celebratingFirstTotal = firstNetWorthPhase === "celebrate";
  const activationChecklist =
    !celebratingFirstTotal && shouldShowActivationChecklist(activationInput);
  const trackingCompleteness =
    !celebratingFirstTotal &&
    !activationChecklist &&
    shouldShowBridgeTrackingCompleteness({
      snapshot: input.onboardingSnapshot,
      focus,
      onboardingVisible: false,
      gettingStartedVisible: false,
      dismissed: input.dismiss.trackingCompletenessDismissed,
    });

  return {
    activationChecklist,
    trackingCompleteness,
    notesPrompt: !celebratingFirstTotal && !activationChecklist,
  };
}

const BRIDGE_SIGNALS_SERVER_DEFAULT: BridgeSignalsVisibility = {
  activationChecklist: false,
  trackingCompleteness: false,
  notesPrompt: false,
};

/**
 * SSR / hydration snapshot for useSyncExternalStore.
 *
 * Activation visibility depends on **per-captain localStorage dismiss** (and
 * scoped user id), which the server cannot read. Painting the checklist on SSR
 * with `dismissed: false` caused a flash: card in HTML → hydrate → hide.
 *
 * Fail closed: never SSR the Einrichten card. Client snapshot reveals it only
 * when open steps remain and the captain has not dismissed. First-run may appear
 * one paint after hydrate; dismissed captains never see the card.
 *
 * Always returns a module singleton — React requires Object.is-stable results
 * from getServerSnapshot ("cached to avoid an infinite loop").
 */
export function getBridgeSignalsServerSnapshot(_input?: {
  captainFocus?: CaptainFocus;
  onboardingSnapshot?: FamilyWealthOnboardingSnapshot;
}): BridgeSignalsVisibility {
  void _input;
  return BRIDGE_SIGNALS_SERVER_DEFAULT;
}

function bridgeSignalsInputKey(input: BridgeSignalsVisibilityInput): string {
  const onboarding = input.onboardingSnapshot;
  const activationState = getActivationClientState();
  const skipKeys = Object.keys(activationState.skipped).sort().join(",");
  return [
    input.captainFocus ?? DEFAULT_CAPTAIN_FOCUS,
    encodeURIComponent(activationState.confirmedHouseholdName ?? ""),
    encodeURIComponent(onboarding.householdName ?? ""),
    encodeURIComponent(onboarding.suggestedHouseholdName ?? ""),
    onboarding.hasRealBooking ? 1 : 0,
    onboarding.hasPortfolio ? 1 : 0,
    onboarding.hasHousehold ? 1 : 0,
    onboarding.hasCashLinked ? 1 : 0,
    onboarding.hasAnyAccount ? 1 : 0,
    onboarding.hasPortfolioAccount ? 1 : 0,
    onboarding.hasBudgetRules ? 1 : 0,
    onboarding.hasRecentActuals ? 1 : 0,
    onboarding.hasFleetPositions ? 1 : 0,
    onboarding.hasRecentActivity ? 1 : 0,
    onboarding.hasBtcWatchConnected ? 1 : 0,
    onboarding.hasOpenBankingConnected ? 1 : 0,
    onboarding.hasOpenBankingMapped ? 1 : 0,
    onboarding.hasOpenBankingSynced ? 1 : 0,
    onboarding.hasFamilyMember ? 1 : 0,
    onboarding.hasBudgetPlan ? 1 : 0,
    activationState.dismissed ? 1 : 0,
    activationState.completionSeen ? 1 : 0,
    activationState.serverPrefsLoaded ? 1 : 0,
    activationState.forceOpen ? 1 : 0,
    activationState.journeyActive ? 1 : 0,
    skipKeys,
    input.dismiss.trackingCompletenessDismissed ? 1 : 0,
    input.features?.household_invites ? 1 : 0,
    input.features?.bank_open_banking ? 1 : 0,
    input.features?.openBankingLive ? 1 : 0,
    input.features?.planId ?? "",
    input.firstNetWorthFacts?.hasFileImport ? 1 : 0,
    input.firstNetWorthFacts?.hasManualAccount ? 1 : 0,
    input.firstNetWorthFacts?.hasBargeldKonto ? 1 : 0,
    input.firstNetWorthFacts?.hasSachwert ? 1 : 0,
    input.firstNetWorthFacts?.realTotalShown ? 1 : 0,
    readFirstNetWorthRecord(),
  ].join("|");
}

let cachedBridgeSignalsInputKey = "";
let cachedBridgeSignalsVisibility: BridgeSignalsVisibility =
  BRIDGE_SIGNALS_SERVER_DEFAULT;

/** Stable snapshot for useSyncExternalStore — must not allocate each call. */
export function getBridgeSignalsVisibilityClientSnapshot(
  input: BridgeSignalsVisibilityInput,
): BridgeSignalsVisibility {
  const key = bridgeSignalsInputKey(input);
  if (key === cachedBridgeSignalsInputKey) {
    return cachedBridgeSignalsVisibility;
  }
  cachedBridgeSignalsInputKey = key;
  cachedBridgeSignalsVisibility = resolveBridgeSignalsVisibility(input);
  return cachedBridgeSignalsVisibility;
}

export function budgetSpendCategoryHref(
  year: number,
  month: number,
  category: string,
): string {
  const params = new URLSearchParams({
    year: String(year),
    month: String(month),
    category,
  });
  return `/budget/spend?${params.toString()}`;
}
