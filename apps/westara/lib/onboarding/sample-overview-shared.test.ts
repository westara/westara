import { describe, expect, it } from "vitest";

import {
  sampleOverviewExitHref,
  sampleOverviewHref,
} from "./sample-overview-shared";

describe("sample overview paths", () => {
  it("keeps the onboarding handoff only when asked", () => {
    expect(sampleOverviewHref(true)).toBe("/sample-overview?from=onboarding");
    expect(sampleOverviewHref(false)).toBe("/sample-overview");
  });

  it("keeps cash mode on the way there and back", () => {
    expect(sampleOverviewHref(true, "cash")).toBe(
      "/sample-overview?mode=cash&from=onboarding",
    );
    expect(sampleOverviewHref(true, "portfolio")).toBe(
      "/sample-overview?from=onboarding",
    );
    expect(sampleOverviewExitHref(true, "cash")).toBe(
      "/import?mode=cash&from=onboarding",
    );
    expect(sampleOverviewExitHref(true, "portfolio")).toBe(
      "/import?from=onboarding",
    );
    expect(sampleOverviewExitHref(false, "cash")).toBe("/bridge");
  });

  it("keeps a chosen import scope on the way there and back", () => {
    expect(sampleOverviewHref(true, "portfolio", "logbook")).toBe(
      "/sample-overview?scope=logbook&from=onboarding",
    );
    expect(sampleOverviewHref(true, "cash", "workbook")).toBe(
      "/sample-overview?mode=cash&scope=workbook&from=onboarding",
    );
    expect(sampleOverviewExitHref(true, "portfolio", "logbook")).toBe(
      "/import?scope=logbook&from=onboarding",
    );
    expect(sampleOverviewExitHref(true, "cash", "workbook")).toBe(
      "/import?mode=cash&scope=workbook&from=onboarding",
    );
    // The usual scope stays out of the address.
    expect(sampleOverviewExitHref(true, "portfolio", "auto")).toBe(
      "/import?from=onboarding",
    );
    expect(sampleOverviewHref(false, "cash", "logbook")).toBe(
      "/sample-overview",
    );
  });

  it("exits to the import page from onboarding, else the overview", () => {
    expect(sampleOverviewExitHref(true)).toBe("/import?from=onboarding");
    expect(sampleOverviewExitHref(false)).toBe("/bridge");
  });
});
