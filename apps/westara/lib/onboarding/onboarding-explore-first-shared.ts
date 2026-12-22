/** Client-safe defaults for onboarding "explore first" soft skip. */

import {
  type CaptainFocus,
  DEFAULT_CAPTAIN_FOCUS,
} from "@/lib/captain/core/captain-focus-shared";
import type {
  OnboardingPortfolioChoice,
  OnboardingStep,
} from "@/lib/onboarding/onboarding-shared";

export type ExploreFirstCompletionInput = {
  step: OnboardingStep;
  captainFocus: CaptainFocus;
  displayName: string;
  defaultDisplayName: string;
  baseCurrency: string;
  timezone: string;
};

export type ExploreFirstCompletion = {
  captainFocus: CaptainFocus;
  portfolioChoice: OnboardingPortfolioChoice;
  displayName: string;
};

/** Soft skip remaining steps — empty start, no demo seed. */
export function resolveExploreFirstCompletion(
  input: ExploreFirstCompletionInput,
): ExploreFirstCompletion {
  const captainFocus =
    input.step === "focus" ? input.captainFocus : DEFAULT_CAPTAIN_FOCUS;
  const displayName =
    input.displayName.trim() || input.defaultDisplayName.trim() || "You";

  return {
    captainFocus,
    portfolioChoice: "fresh",
    displayName,
  };
}
