import { describe, expect, it } from "vitest";

import {
  budgetCategoryClassificationChip,
  budgetCategoryPickerLabel,
  budgetCategoryPickerMeta,
} from "@/lib/captain/budget/budget-category-option-copy-shared";

const labels = {
  categoryName: (value: string) => value,
  entryKind: (kind: string) =>
    kind === "fixed" ? "Fixed" : kind === "variable" ? "Flexible" : "One-off",
  recurrence: (rec: string) => rec,
  emoji: () => "🛡️",
};

describe("budgetCategoryPickerLabel", () => {
  it("includes kind and recurrence for fixed monthly insurance", () => {
    expect(
      budgetCategoryPickerLabel(
        {
          value: "Insurance",
          defaultKind: "fixed",
          defaultRecurrence: "monthly",
          hint: "",
        },
        labels,
      ),
    ).toBe("Insurance · Fixed · monthly");
  });

  it("omits kind for uncategorized Other", () => {
    expect(
      budgetCategoryPickerLabel(
        {
          value: "Other",
          defaultKind: null,
          defaultRecurrence: null,
          hint: "",
        },
        labels,
      ),
    ).toBe("Other");
  });

  it("omits recurrence for variable categories", () => {
    expect(
      budgetCategoryPickerLabel(
        {
          value: "Groceries",
          defaultKind: "variable",
          defaultRecurrence: "monthly",
          hint: "",
        },
        labels,
      ),
    ).toBe("Groceries · Flexible");
  });

  it("can include emoji prefix", () => {
    expect(
      budgetCategoryPickerLabel(
        {
          value: "Insurance",
          defaultKind: "fixed",
          defaultRecurrence: "monthly",
          hint: "",
        },
        labels,
        { includeEmoji: true },
      ),
    ).toBe("🛡️ Insurance · Fixed · monthly");
  });
});

describe("budgetCategoryPickerMeta", () => {
  it("returns kind and schedule without category name", () => {
    expect(
      budgetCategoryPickerMeta(
        { defaultKind: "fixed", defaultRecurrence: "monthly" },
        labels,
      ),
    ).toBe("Fixed · monthly");
  });
});

describe("budgetCategoryClassificationChip", () => {
  it("formats fixed with recurrence", () => {
    expect(budgetCategoryClassificationChip("fixed", "yearly", labels)).toBe(
      "Fixed · yearly",
    );
  });

  it("omits recurrence for fixed bills without a schedule", () => {
    expect(budgetCategoryClassificationChip("fixed", null, labels)).toBe(
      "Fixed",
    );
  });
});
