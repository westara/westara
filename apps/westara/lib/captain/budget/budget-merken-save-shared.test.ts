import { describe, expect, it } from "vitest";

import {
  type BudgetMerkenSaveInput,
  planBudgetMerkenSave,
} from "@/lib/captain/budget/budget-merken-save-shared";

const covering = { id: "kiosk", category: "Fees", flow: "expense" as const };

function plan(
  patch: Partial<BudgetMerkenSaveInput> = {},
): ReturnType<typeof planBudgetMerkenSave> {
  return planBudgetMerkenSave({
    remember: false,
    scope: "booking",
    pattern: "kiosk",
    category: "Fees",
    flow: "expense",
    coveringAgrees: false,
    covering: null,
    exactMatch: null,
    ...patch,
  });
}

describe("planBudgetMerkenSave", () => {
  it("skips Merken when the checkbox is off", () => {
    expect(plan({ remember: false, scope: "year" })).toEqual({
      createPattern: null,
      applyRuleId: null,
      applyScope: null,
      blockedDuplicate: false,
    });
  });

  it("creates a rule without rewriting history for this booking only", () => {
    expect(
      plan({ remember: true, scope: "booking", pattern: " Kiosk " }),
    ).toEqual({
      createPattern: "kiosk",
      applyRuleId: null,
      applyScope: null,
      blockedDuplicate: false,
    });
  });

  it("creates and applies when a period is selected", () => {
    expect(plan({ remember: true, scope: "month" }).applyScope).toBe("month");
    expect(plan({ remember: true, scope: "year" }).createPattern).toBe("kiosk");
  });

  it("does not create a one-letter needle", () => {
    expect(plan({ remember: true, scope: "month", pattern: "k" })).toEqual({
      createPattern: null,
      applyRuleId: null,
      applyScope: null,
      blockedDuplicate: false,
    });
  });

  it("applies an agreeing rule on a period and does not create another", () => {
    expect(
      plan({
        remember: false,
        scope: "year",
        coveringAgrees: true,
        covering,
      }),
    ).toEqual({
      createPattern: null,
      applyRuleId: "kiosk",
      applyScope: "year",
      blockedDuplicate: false,
    });
  });

  it("leaves an agreeing rule untouched when the scope is this booking", () => {
    expect(
      plan({
        scope: "booking",
        coveringAgrees: true,
        covering,
      }).applyRuleId,
    ).toBeNull();
  });

  it("prefers the exact agreeing needle over a broader cover", () => {
    expect(
      plan({
        scope: "month",
        coveringAgrees: true,
        covering,
        exactMatch: { id: "full", category: "Fees", flow: "expense" },
      }).applyRuleId,
    ).toBe("full");
  });

  it("blocks a second rule when the needle already maps to another category", () => {
    expect(
      plan({
        remember: true,
        scope: "year",
        category: "Fees",
        exactMatch: { id: "kiosk", category: "Groceries", flow: "expense" },
      }),
    ).toEqual({
      createPattern: null,
      applyRuleId: null,
      applyScope: null,
      blockedDuplicate: true,
    });
  });

  it("reuses an exact rule that already has this category", () => {
    expect(
      plan({
        remember: true,
        scope: "month",
        exactMatch: covering,
      }),
    ).toEqual({
      createPattern: null,
      applyRuleId: "kiosk",
      applyScope: "month",
      blockedDuplicate: false,
    });
  });
});
