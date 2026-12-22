import { describe, expect, it } from "vitest";

import {
  isOnboardingCurrency,
  resolveDefaultCaptainCurrency,
  shouldSkipOnboardingProfileStep,
} from "@/lib/onboarding/onboarding-profile-defaults-shared";
import { visibleOnboardingSteps } from "@/lib/onboarding/onboarding-shared";

describe("resolveDefaultCaptainCurrency", () => {
  it("prefers America timezones → USD", () => {
    expect(
      resolveDefaultCaptainCurrency({ timezone: "America/New_York" }),
    ).toBe("USD");
  });

  it("maps London → GBP and Zurich → CHF", () => {
    expect(resolveDefaultCaptainCurrency({ timezone: "Europe/London" })).toBe(
      "GBP",
    );
    expect(resolveDefaultCaptainCurrency({ timezone: "Europe/Zurich" })).toBe(
      "CHF",
    );
  });

  it("defaults European zones and de locale to EUR", () => {
    expect(resolveDefaultCaptainCurrency({ timezone: "Europe/Berlin" })).toBe(
      "EUR",
    );
    expect(resolveDefaultCaptainCurrency({ locale: "de" })).toBe("EUR");
    expect(resolveDefaultCaptainCurrency({})).toBe("EUR");
  });
});

describe("shouldSkipOnboardingProfileStep", () => {
  it("skips when a real name is present", () => {
    expect(shouldSkipOnboardingProfileStep("Alex Fisher")).toBe(true);
    expect(shouldSkipOnboardingProfileStep("  Max  ")).toBe(true);
  });

  it("keeps profile for empty or placeholder names", () => {
    expect(shouldSkipOnboardingProfileStep("")).toBe(false);
    expect(shouldSkipOnboardingProfileStep("   ")).toBe(false);
    expect(shouldSkipOnboardingProfileStep(null)).toBe(false);
    expect(shouldSkipOnboardingProfileStep("You")).toBe(false);
    expect(shouldSkipOnboardingProfileStep("you")).toBe(false);
    expect(shouldSkipOnboardingProfileStep("Captain")).toBe(false);
  });
});

describe("isOnboardingCurrency", () => {
  it("accepts wizard currencies only", () => {
    expect(isOnboardingCurrency("EUR")).toBe(true);
    expect(isOnboardingCurrency("BTC")).toBe(false);
  });
});

describe("visibleOnboardingSteps with includeProfile / includeFocus", () => {
  it("omits profile when includeProfile is false", () => {
    expect(
      visibleOnboardingSteps("unified", { includeProfile: false }),
    ).toEqual(["focus", "complete"]);
    expect(
      visibleOnboardingSteps("portfolio", { includeProfile: false }),
    ).toEqual(["focus", "complete"]);
    expect(
      visibleOnboardingSteps("household", { includeProfile: false }),
    ).toEqual(["focus", "complete"]);
  });

  it("omits focus when includeFocus is false (signup intent)", () => {
    expect(
      visibleOnboardingSteps("portfolio", {
        includeProfile: false,
        includeFocus: false,
      }),
    ).toEqual(["complete"]);
    expect(
      visibleOnboardingSteps("unified", {
        includeProfile: false,
        includeFocus: false,
      }),
    ).toEqual(["complete"]);
  });

  it("keeps profile by default", () => {
    expect(visibleOnboardingSteps("unified")[0]).toBe("profile");
  });
});
