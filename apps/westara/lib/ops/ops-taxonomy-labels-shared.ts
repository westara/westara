/**
 * Captain UI labels for Ops Taxonomy — EN/DE without switching the console locale.
 */

import { isBudgetCashSpentCategory } from "@/lib/captain/budget/budget-categories-shared";
import { budgetCategoryMessageKey } from "@/lib/captain/budget/budget-category-slugs";
import deFleet from "@/lib/i18n/namespace-snippets/budget-fleet-logbook-de.json";
import enFleet from "@/lib/i18n/namespace-snippets/budget-fleet-logbook-en.json";
import deCashWallet from "@/lib/i18n/namespace-snippets/cash-wallet-de.json";
import enCashWallet from "@/lib/i18n/namespace-snippets/cash-wallet-en.json";

export const OPS_TAXONOMY_LABEL_LOCALES = ["en", "de"] as const;

export type OpsTaxonomyLabelLocale =
  (typeof OPS_TAXONOMY_LABEL_LOCALES)[number];

type CategoryBag = Record<string, string>;

function categoryBag(locale: OpsTaxonomyLabelLocale): CategoryBag {
  const root = locale === "de" ? deFleet : enFleet;
  return root.budget.categories as CategoryBag;
}

export function opsTaxonomyUiLabel(
  category: string,
  locale: OpsTaxonomyLabelLocale,
): string {
  if (isBudgetCashSpentCategory(category)) {
    return (locale === "de" ? deCashWallet : enCashWallet).cash.categoryName;
  }
  const slug = budgetCategoryMessageKey(category);
  if (!slug) return category;
  return categoryBag(locale)[slug] ?? category;
}
