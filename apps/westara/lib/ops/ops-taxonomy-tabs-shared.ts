/** Ops Taxonomy tabs (`/ops/budget/categories`) + live 12-color bucket model. */

import {
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  BUDGET_CASH_SPENT_CATEGORY,
  BUDGET_EXPENSE_CATEGORY_OPTIONS,
  BUDGET_INCOME_CATEGORY_OPTIONS,
  type BudgetFlow,
  UNCATEGORIZED_BUDGET_CATEGORY,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  CATEGORY_TILE_FILL_CSS,
  CATEGORY_TILE_PALETTE_META,
  type CategoryTilePaletteMeta,
  type CategoryTileTintId,
  resolveCategoryTileTintId,
} from "@/lib/captain/budget/budget-category-tiles-shared";

export const OPS_TAXONOMY_TABS = ["categories", "colors"] as const;

export type OpsTaxonomyTab = (typeof OPS_TAXONOMY_TABS)[number];

export function parseOpsTaxonomyTab(
  raw: string | null | undefined,
): OpsTaxonomyTab {
  if (raw === "colors" || raw === "palette") {
    return "colors";
  }
  return "categories";
}

export function opsTaxonomyHref(tab: OpsTaxonomyTab = "categories"): string {
  if (tab === "colors") return "/ops/budget/categories?tab=colors";
  return "/ops/budget/categories";
}

export type TaxonomyColorItem = {
  /** Key passed into BudgetCategoryTile (canonical label or sentinel). */
  tileCategory: string;
  /** Display name in the Ops console (English canonical). */
  label: string;
  flow: BudgetFlow;
  /** Optional compact note (e.g. "Both flows", "System", "Fallback"). */
  badge?: string;
  /** True when `opsTaxonomyUiLabel` applies to `tileCategory`. */
  hasLocalizedUiLabel: boolean;
};

export type TaxonomyColorBucket = {
  meta: CategoryTilePaletteMeta;
  fillVarName: string;
  items: TaxonomyColorItem[];
};

function cssVarName(css: string): string {
  const match = /^var\((--[^)]+)\)$/.exec(css);
  return match?.[1] ?? css;
}

/**
 * Group every built-in category, `cash_spent`, and custom-category fallbacks
 * under their live resolved 12-fill tint bucket.
 */
export function buildTaxonomyColorBuckets(): TaxonomyColorBucket[] {
  const byId = new Map<CategoryTileTintId, TaxonomyColorBucket>();
  for (const meta of CATEGORY_TILE_PALETTE_META) {
    byId.set(meta.id, {
      meta,
      fillVarName: cssVarName(CATEGORY_TILE_FILL_CSS[meta.id]),
      items: [],
    });
  }

  for (const option of BUDGET_INCOME_CATEGORY_OPTIONS) {
    // Account transfer is shared and shown once on `move` with a "Both flows" badge.
    if (option.value === BUDGET_ACCOUNT_TRANSFER_CATEGORY) continue;
    const tint = resolveCategoryTileTintId(option.value, "income");
    byId.get(tint)?.items.push({
      tileCategory: option.value,
      label:
        option.value === UNCATEGORIZED_BUDGET_CATEGORY
          ? "Other (income)"
          : option.value,
      flow: "income",
      hasLocalizedUiLabel: true,
    });
  }

  // Custom income fallback sample
  const customIncomeTint = resolveCategoryTileTintId(
    "__custom_income__",
    "income",
  );
  byId.get(customIncomeTint)?.items.push({
    tileCategory: "__custom_income__",
    label: "Custom income",
    flow: "income",
    badge: "Fallback",
    hasLocalizedUiLabel: false,
  });

  for (const option of BUDGET_EXPENSE_CATEGORY_OPTIONS) {
    const tint = resolveCategoryTileTintId(option.value, "expense");
    byId.get(tint)?.items.push({
      tileCategory: option.value,
      label:
        option.value === UNCATEGORIZED_BUDGET_CATEGORY
          ? "Other (expense)"
          : option.value,
      flow: "expense",
      badge:
        option.value === BUDGET_ACCOUNT_TRANSFER_CATEGORY
          ? "Both flows"
          : undefined,
      hasLocalizedUiLabel: true,
    });
  }

  // System cash_spent
  const cashTint = resolveCategoryTileTintId(
    BUDGET_CASH_SPENT_CATEGORY,
    "expense",
  );
  byId.get(cashTint)?.items.push({
    tileCategory: BUDGET_CASH_SPENT_CATEGORY,
    label: "Cash spent",
    flow: "expense",
    badge: "System",
    hasLocalizedUiLabel: true,
  });

  // Custom expense fallback sample
  const customExpenseTint = resolveCategoryTileTintId(
    "__custom_expense__",
    "expense",
  );
  byId.get(customExpenseTint)?.items.push({
    tileCategory: "__custom_expense__",
    label: "Custom expense",
    flow: "expense",
    badge: "Fallback",
    hasLocalizedUiLabel: false,
  });

  return CATEGORY_TILE_PALETTE_META.map((meta) => {
    const bucket = byId.get(meta.id);
    if (!bucket) {
      return {
        meta,
        fillVarName: cssVarName(CATEGORY_TILE_FILL_CSS[meta.id]),
        items: [],
      };
    }
    return bucket;
  });
}
