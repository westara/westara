/** Client-safe onboarding types and route helpers. */

import {
  type CaptainFocus,
  DEFAULT_CAPTAIN_FOCUS,
} from "@/lib/captain/core/captain-focus-shared";
import type { VisibleOnboardingStepsOptions } from "@/lib/onboarding/onboarding-profile-defaults-shared";

export const ONBOARDING_STEPS = [
  "profile",
  "focus",
  "portfolio",
  "household",
  "complete",
] as const;

export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/**
 * Steps shown during onboarding.
 * - Daten (import vs manual) is not a preference fork — Einrichten owns
 *   first real data. The `portfolio` id stays in {@link ONBOARDING_STEPS}
 *   for snapshots / analytics only.
 * - Household name is not asked. The `household` id stays for old snapshots
 *   and analytics. Naming lives in Einstellungen and on the invite form.
 * - Skip profile when signup already provided a real display name
 *   (`includeProfile: false`).
 * - Skip focus when soft intent was chosen at Konto erstellen
 *   (`includeFocus: false`).
 */
export function visibleOnboardingSteps(
  _focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
  options?: VisibleOnboardingStepsOptions,
): OnboardingStep[] {
  const includeProfile = options?.includeProfile !== false;
  const includeFocus = options?.includeFocus !== false;

  const steps: OnboardingStep[] = ["profile", "focus", "complete"];

  return steps.filter((step) => {
    if (!includeProfile && step === "profile") return false;
    if (!includeFocus && step === "focus") return false;
    return true;
  });
}

export type OnboardingPortfolioChoice = "fresh" | "import";

export type OnboardingProfileInput = {
  displayName: string;
  baseCurrency: string;
  timezone: string;
};

export type OnboardingCompleteInput = {
  profile: OnboardingProfileInput;
  portfolioChoice: OnboardingPortfolioChoice;
  householdName?: string;
  /** Optional partner invite — Monarch-style early collaboration (Family/sovereign). */
  partnerEmail?: string;
  captainFocus?: CaptainFocus;
  /** The assistant answer. "none" switches automatic AI insights off. */
  assistant?: "builtin" | "mcp" | "none";
  analytics?: {
    totalDurationMs?: number;
    exploreFirst?: boolean;
    skippedAtStep?: OnboardingStep | "assistant";
  };
};

export const ONBOARDING_EXEMPT_PATHS = new Set([
  "/onboarding",
  "/verify-email",
  "/confirm-email",
  "/login",
  "/sign-up",
  "/setup",
  "/invite",
  "/auth/confirm",
]);

export function isOnboardingExemptPath(path: string): boolean {
  if (ONBOARDING_EXEMPT_PATHS.has(path)) return true;
  return path.startsWith("/api/onboarding") || path.startsWith("/api/setup");
}

/** Onboarding completion must not re-seed portfolio data for existing captains. */
export function shouldApplyOnboardingCompletion(completed: boolean): boolean {
  return !completed;
}
