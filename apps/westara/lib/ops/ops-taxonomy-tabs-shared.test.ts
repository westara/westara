import { describe, expect, it } from "vitest";

import {
  BUDGET_CASH_SPENT_CATEGORY,
  BUDGET_EXPENSE_CATEGORY_OPTIONS,
  BUDGET_INCOME_CATEGORY_OPTIONS,
} from "@/lib/captain/budget/budget-categories-shared";
import { CATEGORY_TILE_TINT_IDS } from "@/lib/captain/budget/budget-category-tiles-shared";
import {
  buildTaxonomyColorBuckets,
  opsTaxonomyHref,
  parseOpsTaxonomyTab,
} from "@/lib/ops/ops-taxonomy-tabs-shared";

describe("ops taxonomy tabs", () => {
  it("parses categories and colors tabs with safe defaults", () => {
    expect(parseOpsTaxonomyTab(null)).toBe("categories");
    expect(parseOpsTaxonomyTab(undefined)).toBe("categories");
    expect(parseOpsTaxonomyTab("categories")).toBe("categories");
    expect(parseOpsTaxonomyTab("colors")).toBe("colors");
    expect(parseOpsTaxonomyTab("palette")).toBe("colors");
    expect(parseOpsTaxonomyTab("unknown")).toBe("categories");
  });

  it("builds canonical taxonomy tab links", () => {
    expect(opsTaxonomyHref("categories")).toBe("/ops/budget/categories");
    expect(opsTaxonomyHref("colors")).toBe("/ops/budget/categories?tab=colors");
  });

  it("groups every built-in category, cash_spent, and custom fallbacks into 12 non-empty buckets", () => {
    const buckets = buildTaxonomyColorBuckets();
    expect(buckets.map((b) => b.meta.id)).toEqual([...CATEGORY_TILE_TINT_IDS]);
    for (const bucket of buckets) {
      expect(bucket.items.length, bucket.meta.id).toBeGreaterThan(0);
      expect(bucket.fillVarName).toMatch(/^--captain-tile-fill-/);
    }

    const byId = new Map(buckets.map((b) => [b.meta.id, b]));
    const goldDimItems = byId.get("goldDim")?.items ?? [];
    expect(goldDimItems.map((i) => i.label)).toEqual([
      "Transfers In",
      "Refunds",
      "Other (income)",
      "Custom income",
    ]);

    const lifestyleItems = byId.get("lifestyle")?.items ?? [];
    expect(lifestyleItems.map((i) => i.tileCategory)).toEqual([
      "Childcare & School",
      "Personal Care",
      "Clothing",
    ]);

    const moveItems = byId.get("move")?.items ?? [];
    expect(moveItems.map((i) => i.tileCategory)).toContain(
      BUDGET_CASH_SPENT_CATEGORY,
    );
    expect(
      moveItems.find((i) => i.tileCategory === "Account transfer")?.badge,
    ).toBe("Both flows");

    // Every built-in category appears at least once.
    const allTileCategories = new Set(
      buckets.flatMap((b) => b.items.map((i) => i.tileCategory)),
    );
    for (const opt of [
      ...BUDGET_INCOME_CATEGORY_OPTIONS,
      ...BUDGET_EXPENSE_CATEGORY_OPTIONS,
    ]) {
      expect(allTileCategories.has(opt.value), opt.value).toBe(true);
    }
  });
});
