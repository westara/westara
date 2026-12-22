import { describe, expect, it } from "vitest";
import { BUDGET_CUSTOM_CATEGORY_HINT } from "@/lib/captain/budget/budget-custom-categories-shared";
import {
  budgetEntryClassificationChanged,
  budgetEntryClassificationForForm,
  findForecastMonthEntryForForm,
  resolveApplyScopePersistClassification,
  resolveBudgetFormCategoryHint,
  resolveBudgetFormSubmitCategory,
  shouldAssignDefaultForecastCategory,
} from "@/lib/captain/budget/budget-entry-form-shared";
import { BUDGET_TRANSACTION_ROLLUP_NOTES } from "@/lib/captain/budget/budget-rollup-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

const rollupCapital: BudgetEntryRow = {
  id: "rollup",
  year: 2026,
  month: 7,
  category: "Capital Returns",
  flow: "income",
  entryKind: "variable",
  recurrence: null,
  planned: 0,
  actual: 120,
  variance: 120,
  notes: BUDGET_TRANSACTION_ROLLUP_NOTES,
};

const fixedCapital: BudgetEntryRow = {
  id: "fixed",
  year: 2026,
  month: 7,
  category: "Capital Returns",
  flow: "income",
  entryKind: "fixed",
  recurrence: "monthly",
  planned: 200,
  actual: 0,
  variance: -200,
  notes: null,
};

describe("budgetEntryClassificationForForm", () => {
  it("maps income rollup markers to fixed monthly for the form", () => {
    expect(
      budgetEntryClassificationForForm({
        flow: "income",
        entryKind: "variable",
        recurrence: null,
        notes: BUDGET_TRANSACTION_ROLLUP_NOTES,
      }),
    ).toEqual({ entryKind: "fixed", recurrence: "monthly" });
  });

  it("keeps true variable income lines (Capital Returns) as variable", () => {
    expect(
      budgetEntryClassificationForForm({
        flow: "income",
        entryKind: "variable",
        recurrence: null,
        notes: null,
      }),
    ).toEqual({ entryKind: "variable", recurrence: null });
  });

  it("keeps fixed monthly expense lines unchanged", () => {
    expect(
      budgetEntryClassificationForForm({
        flow: "expense",
        entryKind: "fixed",
        recurrence: "monthly",
        notes: null,
      }),
    ).toEqual({ entryKind: "fixed", recurrence: "monthly" });
  });

  it("clears recurrence for variable expense lines", () => {
    expect(
      budgetEntryClassificationForForm({
        flow: "expense",
        entryKind: "variable",
        recurrence: null,
        notes: null,
      }),
    ).toEqual({ entryKind: "variable", recurrence: null });
  });
});

describe("findForecastMonthEntryForForm", () => {
  it("returns exact fixed match and does not steal the rollup twin", () => {
    expect(
      findForecastMonthEntryForForm([rollupCapital, fixedCapital], {
        year: 2026,
        month: 7,
        category: "Capital Returns",
        flow: "income",
        entryKind: "fixed",
        recurrence: "monthly",
        lineEntryKind: "fixed",
      })?.id,
    ).toBe("fixed");
  });

  it("does not fall back to rollup when creating a fixed plan line", () => {
    expect(
      findForecastMonthEntryForForm([rollupCapital], {
        year: 2026,
        month: 7,
        category: "Capital Returns",
        flow: "income",
        entryKind: "fixed",
        recurrence: "monthly",
        lineEntryKind: "fixed",
      }),
    ).toBeNull();
  });

  it("falls back to rollup for variable / rollup-line planning", () => {
    expect(
      findForecastMonthEntryForForm([rollupCapital], {
        year: 2026,
        month: 7,
        category: "Capital Returns",
        flow: "income",
        entryKind: "variable",
        recurrence: null,
        lineEntryKind: "variable",
      })?.id,
    ).toBe("rollup");
  });
});

describe("budgetEntryClassificationChanged", () => {
  it("is false when form values match the normalized rollup baseline", () => {
    const baseline = budgetEntryClassificationForForm({
      flow: "income",
      entryKind: "variable",
      recurrence: null,
      notes: BUDGET_TRANSACTION_ROLLUP_NOTES,
    });
    expect(
      budgetEntryClassificationChanged(
        { entryKind: "fixed", recurrence: "monthly" },
        baseline,
      ),
    ).toBe(false);
  });

  it("is true when the user changes classification in the form", () => {
    expect(
      budgetEntryClassificationChanged(
        { entryKind: "variable", recurrence: null },
        { entryKind: "fixed", recurrence: "monthly" },
      ),
    ).toBe(true);
  });
});

describe("resolveApplyScopePersistClassification", () => {
  it("keeps income rollup rows on variable so rest-of-year fills the same grid line", () => {
    expect(
      resolveApplyScopePersistClassification({
        entry: rollupCapital,
        formEntryKind: "fixed",
        formRecurrence: "monthly",
      }),
    ).toEqual({ entryKind: "variable", recurrence: null });
  });

  it("uses form classification for ordinary fixed plan lines", () => {
    expect(
      resolveApplyScopePersistClassification({
        entry: fixedCapital,
        formEntryKind: "fixed",
        formRecurrence: "monthly",
      }),
    ).toEqual({ entryKind: "fixed", recurrence: "monthly" });
  });

  it("uses form classification when creating (no entry)", () => {
    expect(
      resolveApplyScopePersistClassification({
        entry: null,
        formEntryKind: "variable",
        formRecurrence: null,
      }),
    ).toEqual({ entryKind: "variable", recurrence: null });
  });
});

describe("resolveBudgetFormCategoryHint", () => {
  it("uses localized copy for built-in categories, not the English catalog", () => {
    expect(
      resolveBudgetFormCategoryHint({
        category: "Groceries",
        localizedHint: "Supermarkt und Essen — ändert sich jede Woche",
        catalogHint: "Food & household consumables",
        customHintToken: BUDGET_CUSTOM_CATEGORY_HINT,
      }),
    ).toBe("Supermarkt und Essen — ändert sich jede Woche");
  });

  it("does not fall back to English when a built-in hint is missing", () => {
    expect(
      resolveBudgetFormCategoryHint({
        category: "Groceries",
        localizedHint: undefined,
        catalogHint: "Food & household consumables",
        customHintToken: BUDGET_CUSTOM_CATEGORY_HINT,
      }),
    ).toBeUndefined();
  });

  it("keeps a free hint on custom categories", () => {
    expect(
      resolveBudgetFormCategoryHint({
        category: "Club dues",
        localizedHint: undefined,
        catalogHint: "Quarterly membership",
        customHintToken: BUDGET_CUSTOM_CATEGORY_HINT,
      }),
    ).toBe("Quarterly membership");
  });
});

describe("shouldAssignDefaultForecastCategory", () => {
  it("does not reset while naming a custom category", () => {
    expect(
      shouldAssignDefaultForecastCategory({
        isCustomCategory: true,
        category: "Eigene Kategorie",
        availableValues: ["Rent", "Groceries"],
      }),
    ).toBe(false);
  });

  it("resets an unknown built-in create to the first available option", () => {
    expect(
      shouldAssignDefaultForecastCategory({
        isCustomCategory: false,
        category: "Eigene Kategorie",
        availableValues: ["Rent", "Groceries"],
      }),
    ).toBe(true);
  });
});

describe("resolveBudgetFormSubmitCategory", () => {
  it("uses the typed custom label, not a leftover built-in", () => {
    expect(
      resolveBudgetFormSubmitCategory({
        isCustomCategory: true,
        customLabel: "  Club dues  ",
        category: "Groceries",
      }),
    ).toBe("Club dues");
  });

  it("rejects a blank custom name", () => {
    expect(
      resolveBudgetFormSubmitCategory({
        isCustomCategory: true,
        customLabel: "   ",
        category: "Groceries",
      }),
    ).toBe("");
  });
});
