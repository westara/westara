/**
 * SSR-safe onboarding wizard first paint + skip resolution (no sessionStorage).
 */

import {
  type CaptainFocus,
  DEFAULT_CAPTAIN_FOCUS,
} from "@/lib/captain/core/captain-focus-shared";
import { DEFAULT_CAPTAIN_TIMEZONE } from "@/lib/captain/profile/timezone-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { resolveDefaultPortfolioChoice } from "@/lib/onboarding/onboarding-intent-shared";
import {
  type OnboardingCurrency,
  resolveDefaultCaptainCurrency,
  shouldSkipOnboardingProfileStep,
} from "@/lib/onboarding/onboarding-profile-defaults-shared";
import type {
  OnboardingPortfolioChoice,
  OnboardingStep,
} from "@/lib/onboarding/onboarding-shared";

export function resolveOnboardingStepWhenSkipped(
  rawStep: OnboardingStep | undefined,
  steps: OnboardingStep[],
  includeProfile: boolean,
  includeFocus: boolean,
): OnboardingStep | undefined {
  if (rawStep && steps.includes(rawStep)) return rawStep;
  if (rawStep === "profile" && !includeProfile) {
    return steps.includes("focus") ? "focus" : steps[0];
  }
  if (rawStep === "focus" && !includeFocus) {
    return steps[0];
  }
  // Legacy snapshots still store Daten (`portfolio`) or the household step.
  if (rawStep === "portfolio" || rawStep === "household") {
    if (steps.includes("complete")) return "complete";
    return steps[0];
  }
  return steps[0];
}

export type OnboardingWizardInitialState = {
  stepIndex: number;
  captainFocus: CaptainFocus;
  portfolioChoice: OnboardingPortfolioChoice;
  displayName: string;
  baseCurrency: OnboardingCurrency;
  timezone: string;
  includeProfile: boolean;
  includeFocus: boolean;
};

export function readOnboardingWizardInitialState(options: {
  initialDisplayName: string;
  locale: CaptainLocale | null;
  initialCaptainFocus?: CaptainFocus;
}): OnboardingWizardInitialState {
  const displayName = options.initialDisplayName.trim();
  const includeProfile = !shouldSkipOnboardingProfileStep(displayName);
  // Signup intent is session-only — always include focus on SSR; client may skip.
  const includeFocus = true;

  const captainFocus = options.initialCaptainFocus ?? DEFAULT_CAPTAIN_FOCUS;

  // Product default TZ for SSR; browser TZ applied after hydrate when no snapshot.
  const timezone = DEFAULT_CAPTAIN_TIMEZONE;
  const baseCurrency = resolveDefaultCaptainCurrency({
    locale: options.locale,
    timezone,
  });

  const portfolioChoice = resolveDefaultPortfolioChoice(captainFocus);

  return {
    stepIndex: 0,
    captainFocus,
    portfolioChoice,
    displayName,
    baseCurrency,
    timezone,
    includeProfile,
    includeFocus,
  };
}
