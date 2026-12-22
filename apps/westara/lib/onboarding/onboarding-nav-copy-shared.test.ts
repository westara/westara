import { describe, expect, it } from "vitest";

import { resolveOnboardingContinueLabelKey } from "@/lib/onboarding/onboarding-nav-copy-shared";
import { visibleOnboardingSteps } from "@/lib/onboarding/onboarding-shared";

describe("resolveOnboardingContinueLabelKey", () => {
  it("uses finish-setup on launch regardless of Daten path", () => {
    expect(
      resolveOnboardingContinueLabelKey({
        step: "complete",
        visibleSteps: visibleOnboardingSteps("unified"),
        captainFocus: "unified",
      }),
    ).toBe("finishSetup");
    expect(
      resolveOnboardingContinueLabelKey({
        step: "complete",
        visibleSteps: visibleOnboardingSteps("household"),
        captainFocus: "household",
      }),
    ).toBe("finishSetup");
  });

  it("routes every focus toward launch after goals", () => {
    expect(
      resolveOnboardingContinueLabelKey(
        "focus",
        visibleOnboardingSteps("unified"),
      ),
    ).toBe("continueToLaunch");
    expect(
      resolveOnboardingContinueLabelKey(
        "focus",
        visibleOnboardingSteps("portfolio"),
      ),
    ).toBe("continueToLaunch");
  });

  it("profile CTA follows launch when focus is skipped", () => {
    const steps = visibleOnboardingSteps("unified", {
      includeProfile: true,
      includeFocus: false,
    });
    expect(steps).toEqual(["profile", "complete"]);
    expect(
      resolveOnboardingContinueLabelKey({
        step: "profile",
        visibleSteps: steps,
      }),
    ).toBe("continueToLaunch");
  });

  it("profile CTA still points at goals when focus is visible", () => {
    const steps = visibleOnboardingSteps("unified", {
      includeProfile: true,
      includeFocus: true,
    });
    expect(
      resolveOnboardingContinueLabelKey({
        step: "profile",
        visibleSteps: steps,
      }),
    ).toBe("continueToFocus");
  });
});
