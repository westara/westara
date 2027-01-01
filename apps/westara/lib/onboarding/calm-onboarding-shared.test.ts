import { describe, expect, it } from "vitest";

import {
  CALM_DATA_PATHS,
  CALM_FUNNEL_STEP,
  CALM_SCREENS,
  type CalmDraft,
  calmNameInitial,
  EMPTY_CALM_ANSWERS,
  isCalmScreenAnswered,
  parseCalmDraft,
  resolveCalmDestination,
  resolveCalmScreens,
  serializeCalmDraft,
} from "@/lib/onboarding/calm-onboarding-shared";
import { ONBOARDING_FUNNEL_STEPS } from "@/lib/onboarding/onboarding-funnel-analytics-shared";

describe("which questions a new captain gets", () => {
  const fresh = {
    hasName: false,
    joinedHousehold: false,
  };

  it("never asks more than four", () => {
    expect(resolveCalmScreens(fresh)).toEqual([
      "name",
      "focus",
      "assistant",
      "data",
    ]);
    expect(CALM_SCREENS).toHaveLength(4);
  });

  it("keeps the AI question for a new captain, whatever the connector does", () => {
    // The connector only decides which answers the screen offers.
    expect(resolveCalmScreens(fresh)).toContain("assistant");
    expect(resolveCalmScreens({ ...fresh, hasName: true })).toContain(
      "assistant",
    );
  });

  it("does not ask for a name it knows", () => {
    expect(resolveCalmScreens({ ...fresh, hasName: true })).not.toContain(
      "name",
    );
  });

  it("asks someone who joined a household only for a name", () => {
    expect(resolveCalmScreens({ ...fresh, joinedHousehold: true })).toEqual([
      "name",
    ]);
    expect(
      resolveCalmScreens({ hasName: true, joinedHousehold: true }),
    ).toEqual([]);
  });

  it("has a funnel step for every question", () => {
    const steps = CALM_SCREENS.map((screen) => CALM_FUNNEL_STEP[screen]);
    expect(new Set(steps).size).toBe(4);
    for (const step of steps) expect(ONBOARDING_FUNNEL_STEPS).toContain(step);
  });
});

describe("Continue", () => {
  it("waits for an answer, and blanks are not a name", () => {
    for (const screen of CALM_SCREENS) {
      expect(isCalmScreenAnswered(screen, EMPTY_CALM_ANSWERS)).toBe(false);
    }
    expect(
      isCalmScreenAnswered("name", { ...EMPTY_CALM_ANSWERS, name: "  " }),
    ).toBe(false);
  });
});

describe("where setup ends", () => {
  it("opens the bank import, or the depot import for a wealth captain", () => {
    expect(resolveCalmDestination("import", "household")).toBe(
      resolveCalmDestination("import", "unified"),
    );
    expect(resolveCalmDestination("import", "portfolio")).not.toBe(
      resolveCalmDestination("import", "household"),
    );
  });

  it("opens the account form for one account", () => {
    expect(resolveCalmDestination("account", "unified")).toBe(
      "/bridge?setup=1&from=onboarding&add=account",
    );
  });

  it("leads from null to the empty dashboard with setup open", () => {
    expect(resolveCalmDestination(null, "unified")).toBe(
      "/bridge?setup=1&from=onboarding",
    );
  });

  it("stays inside the app on every path", () => {
    for (const path of CALM_DATA_PATHS) {
      expect(resolveCalmDestination(path, "unified")).toMatch(/^\/[a-z]/);
    }
  });
});

describe("answers kept for this tab", () => {
  const draft: CalmDraft = {
    email: "alex@example.com",
    screen: "assistant",
    answers: { name: "Alex", focus: "household", assistant: null, data: null },
  };

  it("come back after a reload", () => {
    expect(
      parseCalmDraft(serializeCalmDraft(draft), "Alex@Example.com "),
    ).toEqual(draft);
  });

  it("never reach another account", () => {
    const other = parseCalmDraft(serializeCalmDraft(draft), "kim@example.com");
    expect(other.answers).toEqual(EMPTY_CALM_ANSWERS);
    expect(other.screen).toBeNull();
  });

  it.each(["", "{", "null", "[]", '"x"'])("start afresh from %j", (raw) => {
    expect(parseCalmDraft(raw, draft.email).answers).toEqual(
      EMPTY_CALM_ANSWERS,
    );
  });

  it("drop values the screens do not offer", () => {
    const raw = JSON.stringify({
      email: draft.email,
      screen: "billing",
      answers: { name: 7, focus: "everything", assistant: "x", data: "bank" },
    });
    expect(parseCalmDraft(raw, draft.email)).toEqual({
      email: draft.email,
      screen: null,
      answers: EMPTY_CALM_ANSWERS,
    });
  });
});

describe("the letter in the disc above the name field", () => {
  it("takes the first letter in every alphabet, and nothing without a name", () => {
    expect(calmNameInitial("  marie")).toBe("M");
    expect(calmNameInitial("øyvind")).toBe("Ø");
    expect(calmNameInitial("Мария")).toBe("М");
    expect(calmNameInitial("e\u0301lise")).toBe("É");
    expect(calmNameInitial("\u{1F600}")).toBe("\u{1F600}");
    expect(calmNameInitial("   ")).toBe("");
  });
});
