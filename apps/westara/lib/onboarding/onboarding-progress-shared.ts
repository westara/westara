/** Client-safe onboarding progress helpers. */

import type { OnboardingStep } from "@/lib/onboarding/onboarding-shared";

/**
 * All wizard steps that appear in the rail (including launch / Übersicht).
 * Progress caption must match rail length so “Schritt n von m” is honest.
 */
export function onboardingProgressSteps(
  steps: readonly OnboardingStep[],
): OnboardingStep[] {
  return [...steps];
}

/**
 * 1-based index into the full visible step list (including complete).
 * Launch step is “n of n”, not a hidden extra after “n of n-1”.
 */
export function resolveOnboardingProgressIndex(
  step: OnboardingStep,
  visibleSteps: readonly OnboardingStep[],
): { current: number; total: number } {
  const progressSteps = onboardingProgressSteps(visibleSteps);
  const idx = progressSteps.indexOf(step);
  return {
    current: idx >= 0 ? idx + 1 : progressSteps.length,
    total: Math.max(progressSteps.length, 1),
  };
}
