import { describe, expect, it } from "vitest";

import {
  budgetCategoryOptionsWithPlatformOverrides,
  normalizeBudgetPlatformOverrides,
} from "@/lib/captain/budget/budget-platform-overrides-shared";

describe("normalizeBudgetPlatformOverrides", () => {
  it("keeps valid built-in patches only", () => {
    const rows = normalizeBudgetPlatformOverrides([
      {
        flow: "expense",
        label: "Insurance",
        defaultKind: "fixed",
        defaultRecurrence: "yearly",
        hint: "KFZ + liability",
      },
      { flow: "expense", label: "Not real", hidden: true },
      { flow: "income", label: "Salary — Full-time", hidden: true },
    ]);

    expect(rows).toHaveLength(2);
    expect(rows[0]?.label).toBe("Insurance");
    expect(rows[1]?.hidden).toBe(true);
  });

  it("drops empty patches", () => {
    expect(
      normalizeBudgetPlatformOverrides([{ flow: "expense", label: "Rent" }]),
    ).toHaveLength(0);
  });
});

describe("budgetCategoryOptionsWithPlatformOverrides", () => {
  it("applies kind/recurrence/hint and hides categories", () => {
    const options = budgetCategoryOptionsWithPlatformOverrides("expense", [
      {
        flow: "expense",
        label: "Miscellaneous",
        hidden: true,
      },
      {
        flow: "expense",
        label: "Insurance",
        defaultKind: "fixed",
        defaultRecurrence: "yearly",
        hint: "Platform hint",
      },
    ]);

    expect(options.some((row) => row.value === "Miscellaneous")).toBe(false);
    const insurance = options.find((row) => row.value === "Insurance");
    expect(insurance?.defaultKind).toBe("fixed");
    expect(insurance?.defaultRecurrence).toBe("yearly");
    expect(insurance?.hint).toBe("Platform hint");
  });
});
