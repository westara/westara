import { describe, expect, it } from "vitest";

import { shouldScrollSetupCardIntoView } from "@/lib/captain/bridge/bridge-activation-checklist-shared";

describe("shouldScrollSetupCardIntoView", () => {
  it("skips scroll on 390x844 phone when setup card is already in view below the greeting", () => {
    expect(
      shouldScrollSetupCardIntoView({
        cardTop: 210,
        cardBottom: 680,
        viewportWidth: 390,
        viewportHeight: 844,
      }),
    ).toBe(false);
  });

  it("skips scroll on 390x844 phone even when card bottom extends past fold, keeping greeting visible", () => {
    expect(
      shouldScrollSetupCardIntoView({
        cardTop: 240,
        cardBottom: 920,
        viewportWidth: 390,
        viewportHeight: 844,
      }),
    ).toBe(false);
  });

  it("scrolls when the user has scrolled past the setup card above the viewport", () => {
    expect(
      shouldScrollSetupCardIntoView({
        cardTop: -320,
        cardBottom: 80,
        viewportWidth: 390,
        viewportHeight: 844,
      }),
    ).toBe(true);
  });

  it("scrolls when the setup card sits below the viewport fold", () => {
    expect(
      shouldScrollSetupCardIntoView({
        cardTop: 860,
        cardBottom: 1320,
        viewportWidth: 1440,
        viewportHeight: 900,
      }),
    ).toBe(true);
  });

  it("skips scroll on desktop when card top is comfortably in view", () => {
    expect(
      shouldScrollSetupCardIntoView({
        cardTop: 180,
        cardBottom: 920,
        viewportWidth: 1440,
        viewportHeight: 900,
      }),
    ).toBe(false);
  });
});
