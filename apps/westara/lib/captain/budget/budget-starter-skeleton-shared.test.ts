import { describe, expect, it } from "vitest";

import {
  BUDGET_STARTER_SKELETON_SPECS,
  budgetStarterSkeletonLines,
  isBudgetStarterSkeletonEntry,
} from "@/lib/captain/budget/budget-starter-skeleton-shared";

describe("budget-starter-skeleton-shared", () => {
  it("builds skeleton lines from category defaults", () => {
    const lines = budgetStarterSkeletonLines();
    expect(lines).toHaveLength(BUDGET_STARTER_SKELETON_SPECS.length);
    expect(lines.find((line) => line.category === "Insurance")).toEqual({
      category: "Insurance",
      flow: "expense",
      entryKind: "fixed",
      recurrence: "monthly",
    });
    expect(
      lines.find((line) => line.category === "Salary — Full-time"),
    ).toEqual({
      category: "Salary — Full-time",
      flow: "income",
      entryKind: "fixed",
      recurrence: "monthly",
    });
  });

  it("detects starter skeleton notes", () => {
    expect(
      isBudgetStarterSkeletonEntry({
        notes: "Starter plan line — fill in your amount",
      }),
    ).toBe(true);
    expect(isBudgetStarterSkeletonEntry({ notes: null })).toBe(false);
  });
});
