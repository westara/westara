import { describe, expect, it } from "vitest";
import {
  autoInsightsScopeUserIds,
  shouldSkipAutoInsights,
} from "@/lib/captain/ai/ai-auto-insights-gate-shared";

const MARA = "user-mara";
const TOM = "user-tom";

describe("shouldSkipAutoInsights", () => {
  it("skips when the household flag is on", () => {
    expect(
      shouldSkipAutoInsights({
        householdDisabled: true,
        flags: {},
        filterUserIds: [MARA],
        actorUserId: MARA,
      }),
    ).toBe(true);
  });

  it("skips when the actor switched insights off", () => {
    expect(
      shouldSkipAutoInsights({
        householdDisabled: false,
        flags: { [MARA]: true },
        filterUserIds: [MARA],
        actorUserId: MARA,
      }),
    ).toBe(true);
  });

  it("skips when a partner switched off and the All view includes them", () => {
    expect(
      shouldSkipAutoInsights({
        householdDisabled: false,
        flags: { [MARA]: false, [TOM]: true },
        filterUserIds: [MARA, TOM],
        actorUserId: MARA,
      }),
    ).toBe(true);
  });

  it("does not skip when a partner switched off but the Me view excludes them", () => {
    expect(
      shouldSkipAutoInsights({
        householdDisabled: false,
        flags: { [MARA]: false, [TOM]: true },
        filterUserIds: [MARA],
        actorUserId: MARA,
      }),
    ).toBe(false);
  });

  it("does not skip when nobody switched off", () => {
    expect(
      shouldSkipAutoInsights({
        householdDisabled: false,
        flags: { [MARA]: false, [TOM]: false },
        filterUserIds: [MARA, TOM],
        actorUserId: MARA,
      }),
    ).toBe(false);
  });

  it("does not skip with an empty filter list", () => {
    expect(
      shouldSkipAutoInsights({
        householdDisabled: false,
        flags: { [TOM]: true },
        filterUserIds: [],
        actorUserId: MARA,
      }),
    ).toBe(false);
  });
});

describe("autoInsightsScopeUserIds", () => {
  it("puts the actor first and drops duplicates and blanks", () => {
    expect(
      autoInsightsScopeUserIds({
        actorUserId: MARA,
        filterUserIds: [TOM, MARA, " ", TOM],
      }),
    ).toEqual([MARA, TOM]);
  });
});
