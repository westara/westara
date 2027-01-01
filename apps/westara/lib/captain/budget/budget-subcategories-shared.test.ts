import { describe, expect, it } from "vitest";
import {
  BUDGET_EXPENSE_CATEGORY_OPTIONS,
  BUDGET_INCOME_CATEGORY_OPTIONS,
} from "@/lib/captain/budget/budget-categories-shared";
import { BUDGET_CATEGORY_SLUGS } from "@/lib/captain/budget/budget-category-slugs";
import {
  BUDGET_CATEGORIES_WITHOUT_SUBCATEGORIES,
  BUDGET_SUBCATEGORIES,
  budgetSubcategoriesForParent,
  budgetSubcategoryGroups,
  findBudgetSubcategory,
  normalizeBudgetSubcategoryRollout,
} from "@/lib/captain/budget/budget-subcategories-shared";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";
import {
  opsSubcategoryLabel,
  opsSubcategoryLabelRows,
} from "@/lib/ops/ops-subcategory-labels-shared";

const BUILT_IN = new Set(
  [...BUDGET_EXPENSE_CATEGORY_OPTIONS, ...BUDGET_INCOME_CATEGORY_OPTIONS].map(
    (option) => option.value,
  ),
);

describe("budget subcategory catalogue", () => {
  it("covers every built-in category and no unknown parent", () => {
    const parents = new Set(BUDGET_SUBCATEGORIES.map((row) => row.parent));
    for (const parent of parents) {
      expect(BUILT_IN.has(parent)).toBe(true);
      expect(BUDGET_CATEGORIES_WITHOUT_SUBCATEGORIES).not.toContain(parent);
    }
    for (const parent of BUDGET_CATEGORIES_WITHOUT_SUBCATEGORIES) {
      expect(BUILT_IN.has(parent)).toBe(true);
      expect(budgetSubcategoriesForParent(parent)).toEqual([]);
    }
    for (const value of BUILT_IN) {
      const covered =
        parents.has(value) ||
        (BUDGET_CATEGORIES_WITHOUT_SUBCATEGORIES as readonly string[]).includes(
          value,
        );
      expect(covered).toBe(true);
    }
  });

  it("keeps unique keys, parent glyphs, and the proposal shape", () => {
    const keys = BUDGET_SUBCATEGORIES.map((row) => row.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(BUDGET_SUBCATEGORIES).toHaveLength(95);
    expect(budgetSubcategoryGroups()).toHaveLength(28);
    expect(budgetSubcategoriesForParent("Transport")).toHaveLength(6);
    expect(budgetSubcategoryGroups()[0]?.parent).toBe("Rent");
    expect(budgetSubcategoryGroups().at(-1)?.parent).toBe("Refunds");

    for (const row of BUDGET_SUBCATEGORIES) {
      expect(row.labelKey).toBe(row.key);
      expect(row.glyph).toBe(BUDGET_CATEGORY_SLUGS[row.parent]);
      expect(row.glyph).not.toBe("fallback");
      expect(findBudgetSubcategory(row.key)).toBe(row);
    }
    expect(findBudgetSubcategory(" missing ")).toBeUndefined();
  });

  it("protects health, donations, sick pay, and the health-insurer refund", () => {
    const protectedKeys = BUDGET_SUBCATEGORIES.filter((row) => row.art9).map(
      (row) => row.key,
    );
    expect(protectedKeys).toEqual([
      "healthClinician",
      "healthPharmacy",
      "healthAids",
      "healthTopUp",
      "donationsCharity",
      "donationsSponsorship",
      "donationsOther",
      "benefitsSick",
      "refundHealth",
    ]);
  });

  it("keeps Personal Care open and every medical sub protected", () => {
    expect(
      budgetSubcategoriesForParent("Personal Care").map((row) => [
        row.key,
        row.art9,
      ]),
    ).toEqual([
      ["personalCareDrugstore", false],
      ["personalCareGrooming", false],
      ["personalCareWellness", false],
    ]);
    expect(
      budgetSubcategoriesForParent("Health & Medical").every((row) => row.art9),
    ).toBe(true);
  });

  it("still resolves the two keys that moved to Personal Care", () => {
    for (const [older, current] of [
      ["miscGrooming", "personalCareGrooming"],
      ["groceriesDrugstore", "personalCareDrugstore"],
    ] as const) {
      expect(findBudgetSubcategory(older)?.key).toBe(current);
      for (const locale of CAPTAIN_LOCALES) {
        expect(opsSubcategoryLabel(older, locale)).toBe(
          opsSubcategoryLabel(current, locale),
        );
      }
    }
    expect(opsSubcategoryLabel("miscGrooming", "de")).toBe(
      "Friseur & Körperpflege",
    );
  });

  it("stores only off, household opt-in, or all", () => {
    expect(normalizeBudgetSubcategoryRollout("off")).toBe("off");
    expect(normalizeBudgetSubcategoryRollout("householdOptIn")).toBe(
      "householdOptIn",
    );
    expect(normalizeBudgetSubcategoryRollout("all")).toBe("all");
    expect(normalizeBudgetSubcategoryRollout("on")).toBe("off");
    expect(normalizeBudgetSubcategoryRollout(null)).toBe("off");
  });
});

describe("subcategory labels", () => {
  it("has one short label per key in every captain locale", () => {
    const keys = BUDGET_SUBCATEGORIES.map((row) => row.key);
    for (const locale of CAPTAIN_LOCALES) {
      for (const key of keys) {
        const label = opsSubcategoryLabel(key, locale);
        expect(label).not.toBe(key);
        expect(label).toBe(label.trim());
        expect(label.endsWith(".")).toBe(false);
        expect(label.length).toBeLessThanOrEqual(48);
        expect(label.toLowerCase()).not.toContain("ruhig");
      }
    }
    expect(
      opsSubcategoryLabelRows("rentCold").map((row) => row.locale),
    ).toEqual([...CAPTAIN_LOCALES]);
    expect(opsSubcategoryLabel("rentCold", "de")).toBe("Kaltmiete");
    expect(opsSubcategoryLabel("benefitsSick", "de")).toBe("Krankengeld");
    expect(opsSubcategoryLabel("refundHealth", "de")).toBe("Krankenkasse");
  });
});
