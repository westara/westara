import { describe, expect, it } from "vitest";

import {
  isOnboardingExemptPath,
  shouldApplyOnboardingCompletion,
  visibleOnboardingSteps,
} from "@/lib/onboarding/onboarding-shared";

describe("isOnboardingExemptPath", () => {
  it("allows auth and onboarding routes", () => {
    expect(isOnboardingExemptPath("/onboarding")).toBe(true);
    expect(isOnboardingExemptPath("/sign-up")).toBe(true);
    expect(isOnboardingExemptPath("/setup")).toBe(true);
    expect(isOnboardingExemptPath("/api/onboarding/status")).toBe(true);
  });

  it("blocks captain routes", () => {
    expect(isOnboardingExemptPath("/bridge")).toBe(false);
    expect(isOnboardingExemptPath("/fleet")).toBe(false);
  });
});

describe("shouldApplyOnboardingCompletion", () => {
  it("allows first-time completion only", () => {
    expect(shouldApplyOnboardingCompletion(false)).toBe(true);
    expect(shouldApplyOnboardingCompletion(true)).toBe(false);
  });
});

describe("visibleOnboardingSteps", () => {
  it("shows profile, focus, and launch for every focus", () => {
    expect(visibleOnboardingSteps("unified")).toEqual([
      "profile",
      "focus",
      "complete",
    ]);
    expect(visibleOnboardingSteps("portfolio")).toEqual([
      "profile",
      "focus",
      "complete",
    ]);
    expect(visibleOnboardingSteps("household")).toEqual([
      "profile",
      "focus",
      "complete",
    ]);
  });

  it("omits profile and focus when signup already collected them", () => {
    expect(
      visibleOnboardingSteps("unified", {
        includeProfile: false,
        includeFocus: false,
      }),
    ).toEqual(["complete"]);
  });
});
