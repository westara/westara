import { isBudgetCashSpentCategory } from "@/lib/captain/budget/budget-categories-shared";
import { budgetCategoryMessageKey } from "@/lib/captain/budget/budget-category-slugs";

type Translate = (key: string) => string;

/**
 * Display label for a stored budget category. The system key "cash_spent"
 * reads cash.categoryName so no locale ever shows the raw key.
 */
export function resolveBudgetCategoryLabel(
  category: string,
  tBudget: Translate,
  tCash: Translate,
): string {
  if (isBudgetCashSpentCategory(category)) return tCash("categoryName");
  const slug = budgetCategoryMessageKey(category);
  return slug ? tBudget(`categories.${slug}`) : category;
}
