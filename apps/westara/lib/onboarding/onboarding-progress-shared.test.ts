import { describe, expect, it } from "vitest";

import {
  onboardingProgressSteps,
  resolveOnboardingProgressIndex,
} from "@/lib/onboarding/onboarding-progress-shared";
import { visibleOnboardingSteps } from "@/lib/onboarding/onboarding-shared";

describe("onboardingProgressSteps", () => {
  it("includes the launch step so rail and caption match", () => {
    expect(onboardingProgressSteps(visibleOnboardingSteps("unified"))).toEqual([
      "profile",
      "focus",
      "complete",
    ]);
  });
});

describe("resolveOnboardingProgressIndex", () => {
  it("returns 1-based index for in-progress steps", () => {
    const steps = visibleOnboardingSteps("unified");
    expect(resolveOnboardingProgressIndex("focus", steps)).toEqual({
      current: 2,
      total: 3,
    });
  });

  it("counts launch as the final step", () => {
    const steps = visibleOnboardingSteps("portfolio");
    expect(resolveOnboardingProgressIndex("complete", steps)).toEqual({
      current: 3,
      total: 3,
    });
  });

  it("matches rail length when profile and focus are skipped", () => {
    const steps = visibleOnboardingSteps("unified", {
      includeProfile: false,
      includeFocus: false,
    });
    expect(resolveOnboardingProgressIndex("complete", steps)).toEqual({
      current: 1,
      total: 1,
    });
  });
});
