import { describe, expect, it } from "vitest";

import { buildShowcasePlan } from "./showcase-tenant-plan";
import {
  showcaseHouseholdMonthEndCents,
  showcasePlanSurfaceProblems,
  showcaseSurfaceProblems,
} from "./showcase-tenant-surface";

describe("showcase surface", () => {
  const plan = buildShowcasePlan();

  it("seeds report-priced Fonds with a positive value", () => {
    const funds = plan.holdings.filter(
      (row) => row.quoteMode === "statement" && row.assetClass === "other",
    );
    expect(funds.map((row) => row.name).sort()).toEqual([
      "DWS Vermögensbildungsfonds I",
      "Deka-Fonds",
      "Fondak",
    ]);
    expect(funds.every((row) => row.valueCents > 0)).toBe(true);
  });

  it("seeds Sparziele that are started and still open", () => {
    expect(plan.goals.map((row) => row.name)).toEqual([
      "Notgroschen",
      "Urlaub & Auto",
      "Eigenkapital Wohnung",
      "Sparbuch Paul",
    ]);
    for (const goal of plan.goals) {
      const ending =
        plan.accounts.find((row) => row.key === goal.accountKey)?.endingCents ??
        0;
      expect(ending).toBeGreaterThan(0);
      expect(ending).toBeLessThan(goal.targetCents);
      const pct = ending / goal.targetCents;
      expect(pct).toBeGreaterThanOrEqual(0.2);
      expect(pct).toBeLessThanOrEqual(0.9);
    }
  });

  it("gives the household a month-end net-worth tape that is not flat", () => {
    const months = showcaseHouseholdMonthEndCents(plan.snapshots);
    expect(months.length).toBeGreaterThanOrEqual(12);
    expect(new Set(months).size).toBe(months.length);
    expect(Math.min(...months)).not.toBe(Math.max(...months));
    expect(months.at(-1)).toBeGreaterThan(months[0] ?? 0);
    expect(showcasePlanSurfaceProblems(plan)).toEqual([]);
  });

  it("flags an empty fund book, empty goals, and a flat tape", () => {
    expect(
      showcaseSurfaceProblems({
        fundCount: 0,
        goalCount: 1,
        monthCents: [1, 2],
      }),
    ).toContain("Showcase funds are empty.");
    expect(
      showcaseSurfaceProblems({
        fundCount: 1,
        goalCount: 0,
        monthCents: [1, 2],
      }),
    ).toContain("Showcase savings goals are empty.");
    expect(
      showcaseSurfaceProblems({
        fundCount: 1,
        goalCount: 1,
        monthCents: [4, 4],
      }),
    ).toContain("Showcase net-worth history is flat.");
    expect(
      showcaseSurfaceProblems({
        fundCount: 2,
        goalCount: 3,
        monthCents: [10, 9, 12],
      }),
    ).toEqual([]);
  });
});
