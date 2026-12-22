/** Client-safe onboarding primary CTA labels by step + launch intent. */

import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import type { OnboardingStep } from "@/lib/onboarding/onboarding-shared";

export type OnboardingContinueLabelKey =
  | "openDashboard"
  | "finishSetup"
  | "continueToFocus"
  | "continueToHousehold"
  | "continueToLaunch"
  | "continue";

export type ResolveOnboardingContinueLabelInput = {
  step: OnboardingStep;
  visibleSteps: readonly OnboardingStep[];
  captainFocus?: CaptainFocus | null;
};

function labelKeyForNextStep(
  nextStep: OnboardingStep | undefined,
): OnboardingContinueLabelKey {
  if (nextStep === "focus") return "continueToFocus";
  if (nextStep === "household") return "continueToHousehold";
  if (nextStep === "complete") return "continueToLaunch";
  return "continue";
}

/**
 * Primary CTA key for the wizard footer.
 * Mid-flow labels follow the **next visible** step (so skipped Ziele does not
 * still say “Continue to Goals”). Launch is always “Finish setup”.
 */
export function resolveOnboardingContinueLabelKey(
  stepOrInput: OnboardingStep | ResolveOnboardingContinueLabelInput,
  visibleStepsArg?: readonly OnboardingStep[],
): OnboardingContinueLabelKey {
  // Back-compat: (step, visibleSteps) call sites / older tests.
  const input: ResolveOnboardingContinueLabelInput =
    typeof stepOrInput === "string"
      ? { step: stepOrInput, visibleSteps: visibleStepsArg ?? [] }
      : stepOrInput;

  const { step, visibleSteps } = input;

  if (step === "complete") return "finishSetup";

  const nextStep = visibleSteps[visibleSteps.indexOf(step) + 1];
  return labelKeyForNextStep(nextStep);
}
