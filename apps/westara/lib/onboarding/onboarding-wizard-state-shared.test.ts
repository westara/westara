import { describe, expect, it } from "vitest";
import { visibleOnboardingSteps } from "@/lib/onboarding/onboarding-shared";
import { resolveOnboardingStepWhenSkipped } from "@/lib/onboarding/onboarding-wizard-state-shared";

describe("resolveOnboardingStepWhenSkipped", () => {
  it("keeps a still-visible snapshot step", () => {
    const steps = visibleOnboardingSteps("unified");
    expect(resolveOnboardingStepWhenSkipped("focus", steps, true, true)).toBe(
      "focus",
    );
  });

  it("moves a stored household step to launch", () => {
    const steps = visibleOnboardingSteps("unified");
    expect(
      resolveOnboardingStepWhenSkipped("household", steps, true, true),
    ).toBe("complete");
  });

  it("resumes past a stored Daten step onto launch", () => {
    const steps = visibleOnboardingSteps("unified");
    expect(
      resolveOnboardingStepWhenSkipped("portfolio", steps, true, true),
    ).toBe("complete");
    const portfolioFocus = visibleOnboardingSteps("portfolio");
    expect(
      resolveOnboardingStepWhenSkipped("portfolio", portfolioFocus, true, true),
    ).toBe("complete");
  });
});
