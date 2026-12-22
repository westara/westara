import { describe, expect, it } from "vitest";

import {
  BUDGET_CUSTOM_CATEGORIES_MAX,
  type BudgetCustomCategory,
  budgetCategoryOptionsWithCustom,
  budgetCustomCategoriesQueryKey,
  budgetCustomCategoryToInsert,
  customCategoryKey,
  findBudgetCustomCategory,
  isBuiltInBudgetCategory,
  legacyLocalCustomCategoriesToRows,
  normalizeBudgetCustomCategories,
  planBudgetCustomCategoryUpdate,
  removedBudgetCustomCategories,
  resolveBudgetCategoryPalette,
} from "@/lib/captain/budget/budget-custom-categories-shared";

describe("budgetCustomCategoriesQueryKey", () => {
  it("keys Me / All / person separately", () => {
    expect(budgetCustomCategoriesQueryKey("me")).toEqual([
      "budget-custom-categories",
      "me",
    ]);
    expect(budgetCustomCategoriesQueryKey(null)).toEqual([
      "budget-custom-categories",
      "all",
    ]);
    expect(
      budgetCustomCategoriesQueryKey("3f0c2d1a-8b47-4e9f-a123-9c8b7a6d5e4f"),
    ).toEqual([
      "budget-custom-categories",
      "3f0c2d1a-8b47-4e9f-a123-9c8b7a6d5e4f",
    ]);
  });
});

describe("budget-custom-categories-shared", () => {
  it("normalizes and dedupes custom rows", () => {
    const rows = normalizeBudgetCustomCategories([
      { label: "  Cafés  ", flow: "expense", defaultKind: "variable" },
      { label: "Cafés", flow: "expense", defaultKind: "fixed" },
      { label: "Rent", flow: "expense", defaultKind: "variable" },
      { label: "Side gig", flow: "income", defaultKind: "one_time" },
      { label: "Bad", flow: "nope", defaultKind: "variable" },
    ]);

    expect(rows).toEqual([
      {
        label: "Cafés",
        flow: "expense",
        defaultKind: "variable",
        defaultRecurrence: "monthly",
      },
      {
        label: "Side gig",
        flow: "income",
        defaultKind: "one_time",
        defaultRecurrence: "monthly",
      },
    ]);
  });

  it("forces recurrence for fixed kinds and blocks built-ins", () => {
    const [row] = normalizeBudgetCustomCategories([
      {
        label: "Insurance copy",
        flow: "expense",
        defaultKind: "fixed",
        defaultRecurrence: "yearly",
      },
    ]);
    expect(row?.defaultRecurrence).toBe("yearly");

    expect(isBuiltInBudgetCategory("Groceries", "expense")).toBe(true);
    expect(isBuiltInBudgetCategory("Pension", "income")).toBe(true);
    expect(isBuiltInBudgetCategory("Rente", "expense")).toBe(false);
    expect(
      findBudgetCustomCategory([], "Groceries", "expense"),
    ).toBeUndefined();
  });

  it("inserts a new label and skips built-ins, duplicates, and the cap", () => {
    expect(budgetCustomCategoryToInsert("  Cafés  ", "expense", [])).toEqual({
      label: "Cafés",
      flow: "expense",
      defaultKind: "variable",
      defaultRecurrence: "monthly",
    });
    expect(
      budgetCustomCategoryToInsert("Insurance copy", "expense", [], {
        defaultKind: "fixed",
        defaultRecurrence: "yearly",
      }),
    ).toMatchObject({ defaultKind: "fixed", defaultRecurrence: "yearly" });
    expect(
      budgetCustomCategoryToInsert("Cafés", "expense", [], {
        defaultKind: "variable",
        defaultRecurrence: "yearly",
      })?.defaultRecurrence,
    ).toBe("monthly");

    expect(budgetCustomCategoryToInsert("   ", "expense", [])).toBeNull();
    expect(
      budgetCustomCategoryToInsert("__custom__", "expense", []),
    ).toBeNull();
    expect(budgetCustomCategoryToInsert("Groceries", "expense", [])).toBeNull();
    expect(budgetCustomCategoryToInsert("Pension", "income", [])).toBeNull();
    expect(budgetCustomCategoryToInsert("Rente", "expense", [])?.label).toBe(
      "Rente",
    );

    const saved: BudgetCustomCategory = {
      label: "Cafés",
      flow: "expense",
      defaultKind: "fixed",
      defaultRecurrence: "monthly",
    };
    expect(
      budgetCustomCategoryToInsert("Cafés", "expense", [saved]),
    ).toBeNull();
    const first = budgetCustomCategoryToInsert("Tea", "expense", []);
    expect(
      budgetCustomCategoryToInsert("Tea", "expense", first ? [first] : []),
    ).toBeNull();

    const full = Array.from(
      { length: BUDGET_CUSTOM_CATEGORIES_MAX },
      (_, i) => ({
        label: `Row ${i}`,
        flow: "expense" as const,
        defaultKind: "variable" as const,
        defaultRecurrence: "monthly" as const,
      }),
    );
    expect(budgetCustomCategoryToInsert("Extra", "expense", full)).toBeNull();
  });

  it("migrates legacy local labels to expense variable rows", () => {
    expect(legacyLocalCustomCategoriesToRows(["Cafés", "Subs"])).toEqual([
      {
        label: "Cafés",
        flow: "expense",
        defaultKind: "variable",
        defaultRecurrence: "monthly",
      },
      {
        label: "Subs",
        flow: "expense",
        defaultKind: "variable",
        defaultRecurrence: "monthly",
      },
    ]);
  });

  it("merges custom rows into category option lists", () => {
    const custom = normalizeBudgetCustomCategories([
      { label: "Cafés", flow: "expense", defaultKind: "variable" },
    ]);
    const values = budgetCategoryOptionsWithCustom("expense", custom).map(
      (row) => row.value,
    );
    expect(values).toContain("Groceries");
    expect(values).toContain("Cafés");
  });

  it("builds palette and stable keys", () => {
    const custom = normalizeBudgetCustomCategories([
      { label: "Cafés", flow: "expense", defaultKind: "variable" },
    ]);
    const palette = resolveBudgetCategoryPalette(custom);
    expect(palette).toContain("Groceries");
    expect(palette).toContain("Cafés");
    expect(custom[0] ? customCategoryKey(custom[0]) : "").toBe("expense:Cafés");
  });

  it("diffs removed household custom categories for cascade", () => {
    const previous = normalizeBudgetCustomCategories([
      { label: "Cafés", flow: "expense", defaultKind: "variable" },
      { label: "Side gig", flow: "income", defaultKind: "one_time" },
    ]);
    const next = normalizeBudgetCustomCategories([
      { label: "Side gig", flow: "income", defaultKind: "one_time" },
    ]);
    expect(removedBudgetCustomCategories(previous, next)).toEqual([
      {
        label: "Cafés",
        flow: "expense",
        defaultKind: "variable",
        defaultRecurrence: "monthly",
      },
    ]);
    expect(removedBudgetCustomCategories(previous, previous)).toEqual([]);
  });

  it("plans a rename when the label or flow changes and a default-only update otherwise", () => {
    const categories = normalizeBudgetCustomCategories([
      { label: "Cafés", flow: "expense", defaultKind: "variable" },
      { label: "Side gig", flow: "income", defaultKind: "one_time" },
    ]);
    const source = categories[0];
    if (!source) throw new Error("missing fixture");

    const renamed = planBudgetCustomCategoryUpdate(categories, source, {
      ...source,
      label: "Coffee",
    });
    expect(renamed.ok).toBe(true);
    if (!renamed.ok) return;
    expect(renamed.rename).toEqual({
      from: { label: "Cafés", flow: "expense" },
      to: { label: "Coffee", flow: "expense" },
    });
    expect(renamed.categories.map((row) => row.label)).toEqual([
      "Coffee",
      "Side gig",
    ]);

    const defaultsOnly = planBudgetCustomCategoryUpdate(categories, source, {
      ...source,
      defaultKind: "fixed",
      defaultRecurrence: "yearly",
    });
    expect(defaultsOnly.ok).toBe(true);
    if (!defaultsOnly.ok) return;
    expect(defaultsOnly.rename).toBeNull();
    expect(defaultsOnly.categories[0]).toMatchObject({
      label: "Cafés",
      defaultKind: "fixed",
      defaultRecurrence: "yearly",
    });

    const duplicate = planBudgetCustomCategoryUpdate(categories, source, {
      ...source,
      label: "Side gig",
      flow: "income",
    });
    expect(duplicate).toEqual({ ok: false, reason: "duplicate" });
  });
});
