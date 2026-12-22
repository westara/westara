import { describe, expect, it } from "vitest";

import { ONBOARDING_STEPS } from "@/lib/onboarding/onboarding-shared";

function shouldAdvanceOnboardingStep(
  current: string | null | undefined,
  next: (typeof ONBOARDING_STEPS)[number],
): boolean {
  if (!current) return true;
  const currentIndex = ONBOARDING_STEPS.indexOf(
    current as (typeof ONBOARDING_STEPS)[number],
  );
  if (currentIndex < 0) return true;
  return ONBOARDING_STEPS.indexOf(next) > currentIndex;
}

describe("onboarding step advancement", () => {
  it("advances from profile to focus", () => {
    expect(shouldAdvanceOnboardingStep("profile", "focus")).toBe(true);
  });

  it("does not regress from household to focus", () => {
    expect(shouldAdvanceOnboardingStep("household", "focus")).toBe(false);
  });

  it("allows first step when unset", () => {
    expect(shouldAdvanceOnboardingStep(null, "profile")).toBe(true);
  });
});
