import { describe, expect, it } from "vitest";

import {
  isOnboardingHandoffQuery,
  ONBOARDING_HANDOFF_PATH,
  ONBOARDING_POST_IMPORT_PATH,
  resolveOnboardingHandoffRedirect,
  resolveOnboardingImportPath,
  withOnboardingHandoffQuery,
} from "@/lib/onboarding/onboarding-handoff-shared";

describe("onboarding handoff", () => {
  it("defaults to Overview setup handoff", () => {
    expect(resolveOnboardingHandoffRedirect()).toBe(ONBOARDING_HANDOFF_PATH);
    expect(ONBOARDING_HANDOFF_PATH).toContain("setup=1");
    expect(ONBOARDING_HANDOFF_PATH).toContain("from=onboarding");
  });

  it("always hands off to Overview setup after launch", () => {
    expect(
      resolveOnboardingHandoffRedirect({
        portfolioChoice: "import",
        captainFocus: "unified",
      }),
    ).toBe(ONBOARDING_HANDOFF_PATH);
    expect(
      resolveOnboardingHandoffRedirect({
        portfolioChoice: "fresh",
        captainFocus: "household",
      }),
    ).toBe(ONBOARDING_HANDOFF_PATH);
    expect(resolveOnboardingImportPath("household")).toBe(
      "/import?mode=cash&from=onboarding",
    );
  });

  it("forces Overview for explore-first even when import was selected", () => {
    expect(
      resolveOnboardingHandoffRedirect({
        exploreFirst: true,
        portfolioChoice: "import",
        captainFocus: "portfolio",
      }),
    ).toBe(ONBOARDING_HANDOFF_PATH);
  });

  it("appends from=onboarding without dropping other params", () => {
    expect(withOnboardingHandoffQuery("/import?mode=cash")).toBe(
      "/import?mode=cash&from=onboarding",
    );
  });

  it("post-import lands on calm Overview (no force setup)", () => {
    expect(ONBOARDING_POST_IMPORT_PATH).toBe("/bridge");
  });

  it("detects the welcome query flag", () => {
    expect(isOnboardingHandoffQuery("onboarding")).toBe(true);
    expect(isOnboardingHandoffQuery("setup")).toBe(false);
    expect(isOnboardingHandoffQuery(null)).toBe(false);
  });
});
