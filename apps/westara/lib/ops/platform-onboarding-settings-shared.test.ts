import { describe, expect, it } from "vitest";

import {
  emptyPlatformOnboardingSettings,
  normalizeMatchFocus,
  normalizePlatformOnboardingSettings,
  platformOnboardingSettingsEqual,
} from "@/lib/ops/platform-onboarding-settings-shared";

describe("platform-onboarding-settings-shared", () => {
  it("defaults to off + match focus", () => {
    const empty = emptyPlatformOnboardingSettings();
    expect(empty.starterShells).toBe("off");
    expect(empty.matchFocus).toBe(true);
    expect(empty.source).toBe("defaults");
    expect(normalizePlatformOnboardingSettings(null)).toEqual({
      starterShells: "off",
      matchFocus: true,
    });
  });

  it("normalizes unknown presets to off", () => {
    expect(
      normalizePlatformOnboardingSettings({
        starterShells: "demo" as never,
        matchFocus: false,
      }),
    ).toEqual({ starterShells: "off", matchFocus: false });
  });

  it("parses match-focus truthy/falsey", () => {
    expect(normalizeMatchFocus(false)).toBe(false);
    expect(normalizeMatchFocus("false")).toBe(false);
    expect(normalizeMatchFocus(true)).toBe(true);
    expect(normalizeMatchFocus(undefined)).toBe(true);
  });

  it("compares policy fields only", () => {
    expect(
      platformOnboardingSettingsEqual(
        { starterShells: "minimal", matchFocus: true },
        { starterShells: "minimal", matchFocus: true },
      ),
    ).toBe(true);
    expect(
      platformOnboardingSettingsEqual(
        { starterShells: "minimal", matchFocus: true },
        { starterShells: "off", matchFocus: true },
      ),
    ).toBe(false);
  });
});
