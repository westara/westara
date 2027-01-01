import { describe, expect, it } from "vitest";
import { PLACEHOLDER_DISPLAY_NAME } from "@/lib/captain/profile/placeholder-name-shared";

import { ONBOARDING_HANDOFF_PATH } from "@/lib/onboarding/onboarding-handoff-shared";
import {
  buildParkedDashboardEntry,
  buildParkedPreferenceCompletion,
  isParkedOnboardingHandoff,
  isPreferenceWizardEnabled,
  PARKED_CAPTAIN_ENTRY,
  parkedPreferenceDisplayName,
  resolveParkedCaptainEntry,
  stripOnboardingFromQuery,
} from "@/lib/onboarding/preference-wizard-shared";

describe("preference wizard park", () => {
  it("keeps the wizard off until there is another question", () => {
    expect(isPreferenceWizardEnabled()).toBe(false);
    expect(PARKED_CAPTAIN_ENTRY).toBe(ONBOARDING_HANDOFF_PATH);
  });

  it("stays on the Einrichten handoff and sends every other path there", () => {
    expect(isParkedOnboardingHandoff("/bridge?setup=1&from=onboarding")).toBe(
      true,
    );
    expect(isParkedOnboardingHandoff("/bridge?from=onboarding&setup=1")).toBe(
      true,
    );
    expect(resolveParkedCaptainEntry("/bridge?setup=1&from=onboarding")).toBe(
      null,
    );
    expect(resolveParkedCaptainEntry("/fleet")).toBe(PARKED_CAPTAIN_ENTRY);
    expect(resolveParkedCaptainEntry("/bridge?setup=1")).toBe(
      PARKED_CAPTAIN_ENTRY,
    );
    expect(resolveParkedCaptainEntry("/onboarding")).toBe(PARKED_CAPTAIN_ENTRY);
    expect(resolveParkedCaptainEntry(null)).toBe(null);
  });

  it("the hand-off also lands on either Übersicht dashboard (no loop)", () => {
    for (const path of ["/bridge/wealth", "/bridge/household"]) {
      expect(isParkedOnboardingHandoff(`${path}?setup=1&from=onboarding`)).toBe(
        true,
      );
      expect(resolveParkedCaptainEntry(`${path}?setup=1&from=onboarding`)).toBe(
        null,
      );
      // Without the hand-off query the dashboards still go to Einrichten.
      expect(resolveParkedCaptainEntry(path)).toBe(PARKED_CAPTAIN_ENTRY);
    }
    expect(
      isParkedOnboardingHandoff("/bridge/other?setup=1&from=onboarding"),
    ).toBe(false);
  });

  it("names the captain and picks currency from the browser timezone", () => {
    expect(parkedPreferenceDisplayName({ displayName: "  Mario  " })).toBe(
      "Mario",
    );
    // No name given: store the marker, never a guess from the mailbox.
    expect(parkedPreferenceDisplayName({ displayName: "  " })).toBe(
      PLACEHOLDER_DISPLAY_NAME,
    );
    expect(parkedPreferenceDisplayName({})).toBe(PLACEHOLDER_DISPLAY_NAME);

    const usd = buildParkedPreferenceCompletion({
      displayName: "Mario",
      locale: "en",
      timezone: "America/New_York",
      captainFocus: "unified",
    });
    expect(usd.profile.baseCurrency).toBe("USD");
    expect(usd.profile.timezone).toBe("America/New_York");
    expect(usd.captainFocus).toBe("unified");
    expect(usd.portfolioChoice).toBe("fresh");
    expect(usd).not.toHaveProperty("householdName");

    const chf = buildParkedPreferenceCompletion({
      displayName: "Mario",
      locale: "de",
      timezone: "Europe/Zurich",
    });
    expect(chf.profile.baseCurrency).toBe("CHF");
    expect(chf.captainFocus).toBe("unified");
  });

  it("resolves one-hop parked dashboard entry and preserves query params", () => {
    expect(buildParkedDashboardEntry("/bridge/wealth")).toBe(
      "/bridge/wealth?setup=1&from=onboarding",
    );
    expect(
      resolveParkedCaptainEntry("/bridge?person=anna", "/bridge/wealth"),
    ).toBe("/bridge/wealth?person=anna&setup=1&from=onboarding");
    expect(resolveParkedCaptainEntry("/onboarding", "/bridge/household")).toBe(
      "/bridge/household?setup=1&from=onboarding",
    );
    // Already on target dashboard with setup=1&from=onboarding -> no redirect.
    expect(
      resolveParkedCaptainEntry(
        "/bridge/wealth?setup=1&from=onboarding",
        "/bridge/wealth",
      ),
    ).toBe(null);
    // On /bridge (not dashboard) even with setup=1&from=onboarding -> hops directly to dashboard.
    expect(
      resolveParkedCaptainEntry(
        "/bridge?setup=1&from=onboarding",
        "/bridge/wealth",
      ),
    ).toBe("/bridge/wealth?setup=1&from=onboarding");
  });

  it("strips only from=onboarding in place while keeping setup=1 and other params", () => {
    expect(
      stripOnboardingFromQuery(
        "/bridge/wealth",
        "?setup=1&from=onboarding&person=anna",
        "#top",
      ),
    ).toBe("/bridge/wealth?setup=1&person=anna#top");
    expect(
      stripOnboardingFromQuery("/bridge/wealth", "?setup=1&from=onboarding"),
    ).toBe("/bridge/wealth?setup=1");
  });
});
