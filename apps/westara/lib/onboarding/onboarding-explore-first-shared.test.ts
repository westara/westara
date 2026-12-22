import { describe, expect, it } from "vitest";

import { resolveExploreFirstCompletion } from "@/lib/onboarding/onboarding-explore-first-shared";

const base = {
  captainFocus: "portfolio" as const,
  displayName: "",
  defaultDisplayName: "You",
  baseCurrency: "EUR",
  timezone: "Europe/Berlin",
};

describe("resolveExploreFirstCompletion", () => {
  it("skips remaining steps with empty-start portfolio", () => {
    expect(resolveExploreFirstCompletion({ ...base, step: "profile" })).toEqual(
      {
        captainFocus: "unified",
        portfolioChoice: "fresh",
        displayName: "You",
      },
    );
  });

  it("keeps selected focus on focus step", () => {
    expect(
      resolveExploreFirstCompletion({
        ...base,
        step: "focus",
        captainFocus: "household",
      }),
    ).toEqual({
      captainFocus: "household",
      portfolioChoice: "fresh",
      displayName: "You",
    });
  });
});
