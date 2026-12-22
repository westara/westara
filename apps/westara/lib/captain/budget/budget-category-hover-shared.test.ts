import { describe, expect, it } from "vitest";

import { buildBudgetCategoryHoverText } from "@/lib/captain/budget/budget-category-hover-shared";

describe("buildBudgetCategoryHoverText", () => {
  it("returns trimmed category definition", () => {
    expect(
      buildBudgetCategoryHoverText(
        "  Proceeds from selling stocks, funds, or assets.  ",
      ),
    ).toBe("Proceeds from selling stocks, funds, or assets.");
  });

  it("returns null when missing or blank", () => {
    expect(buildBudgetCategoryHoverText(undefined)).toBeNull();
    expect(buildBudgetCategoryHoverText(null)).toBeNull();
    expect(buildBudgetCategoryHoverText("   ")).toBeNull();
    expect(buildBudgetCategoryHoverText("")).toBeNull();
  });
});
