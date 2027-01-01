/**
 * Budget category visuals — emoji (plain-text) + Westara monoline (product UI).
 *
 * **Product default:** Westara monoline (`budget-category-westara-icons.tsx`).
 * Lucide remains available via `style="lucide"` for rollback / A-B only.
 *
 * Emoji remain for string-only contexts (toasts, export, picker prefix option).
 */

import { BUDGET_CATEGORY_SLUGS } from "@/lib/captain/budget/budget-category-slugs";

/** Active product glyph set for React UI. */
export type BudgetCategoryIconStyle = "lucide" | "westara";

/**
 * Product category glyph set — Westara monoline on plan, actuals, pickers, rules.
 * Surface aliases kept so call sites stay readable without dual packs.
 */
export const BUDGET_CATEGORY_ICON_STYLE: BudgetCategoryIconStyle = "westara";

/** Year-plan / Budget route category rows. */
export const BUDGET_PLAN_CATEGORY_ICON_STYLE: BudgetCategoryIconStyle =
  BUDGET_CATEGORY_ICON_STYLE;

/** Actuals route category summary / breakdown. */
export const BUDGET_ACTUALS_CATEGORY_ICON_STYLE: BudgetCategoryIconStyle =
  BUDGET_CATEGORY_ICON_STYLE;

/** Canonical glyph keys (aligned with i18n slugs + fallback). */
export const BUDGET_CATEGORY_ICON_KEYS = [
  "rent",
  "groceries",
  "utilities",
  "childcareSchool",
  "transport",
  "insurance",
  "healthMedical",
  "personalCare",
  "donations",
  "entertainment",
  "restaurants",
  "subscriptions",
  "traveling",
  "clothing",
  "savings",
  "debtRepayment",
  "giftsEvents",
  "homeRepairs",
  "projects",
  "fees",
  "accountTransfer",
  "miscellaneous",
  "other",
  "salaryFullTime",
  "salaryPartTime",
  "dividendsInterest",
  "governmentBenefits",
  "capitalReturns",
  "otherIncome",
  "transfersIn",
  "assetSaleProceeds",
  "refunds",
  "cashSpent",
  "fallback",
] as const;

export type BudgetCategoryIconKey = (typeof BUDGET_CATEGORY_ICON_KEYS)[number];

const ICON_KEY_SET = new Set<string>(BUDGET_CATEGORY_ICON_KEYS);

/** Legacy display names → canonical DB category (same as categories-shared). */
const LEGACY_CATEGORY_ALIASES: Record<string, string> = {
  "Kindergarten/School": "Childcare & School",
  "Kindergarten / School": "Childcare & School",
  "Transport/Fuel/Insurance": "Transport",
  "Transport / Fuel / Insurance": "Transport",
  "Health/Insurance": "Health & Medical",
  "Health / Insurance": "Health & Medical",
  "Debt repayment": "Debt Repayment",
  Misc: "Miscellaneous",
  Housing: "Rent",
  Food: "Groceries",
  Travel: "Traveling",
  Restaurant: "Restaurants",
  Subscription: "Subscriptions",
  Transfer: "Account transfer",
  "Account Transfer": "Account transfer",
  "Bank fees": "Fees",
  Fee: "Fees",
  Project: "Projects",
  "Car Insurance": "Insurance",
  Entertainment: "Entertainment & Sport",
  "Income Other": "Other",
  "Child Benefit": "Government Benefits",
  Kindergeld: "Government Benefits",
  Pension: "Government Benefits",
  Rente: "Government Benefits",
};

const CATEGORY_EMOJI: Record<string, string> = {
  cash_spent: "💶",
  Rent: "🏠",
  Groceries: "🛒",
  Utilities: "💡",
  "Childcare & School": "🎒",
  Transport: "🚗",
  Insurance: "🛡️",
  "Health & Medical": "🏥",
  "Personal Care": "🧴",
  Donations: "💛",
  "Entertainment & Sport": "🎬",
  Entertainment: "🎬",
  Restaurants: "🍽️",
  Subscriptions: "📱",
  Traveling: "✈️",
  Clothing: "👕",
  Savings: "🐷",
  "Debt Repayment": "📉",
  "Gifts & Events": "🎁",
  "Home & Repairs": "🔧",
  Projects: "🛠️",
  Fees: "🏦",
  "Account transfer": "↔️",
  Miscellaneous: "✨",
  Other: "📌",
  "Salary — Full-time": "💼",
  "Salary — Part-time": "👋",
  "Dividends & Interest": "📈",
  "Government Benefits": "🏛️",
  "Child Benefit": "🏛️",
  "Capital Returns": "💹",
  "Other Income": "🎉",
  "Transfers In": "📥",
  "Asset Sale Proceeds": "💰",
  Refunds: "↩️",
};

function isBudgetCategoryIconKey(
  value: string,
): value is BudgetCategoryIconKey {
  return ICON_KEY_SET.has(value);
}

/** Resolve canonical category string (alias-aware). */
export function normalizeBudgetCategoryForIcon(category: string): string {
  const trimmed = category.trim();
  return LEGACY_CATEGORY_ALIASES[trimmed] ?? trimmed;
}

/**
 * Map a category label / DB value to a glyph key.
 * Unknown / household custom categories → `fallback`.
 */
export function resolveBudgetCategoryIconKey(
  category: string,
): BudgetCategoryIconKey {
  const normalized = normalizeBudgetCategoryForIcon(category);
  if (normalized === "cash_spent") return "cashSpent";
  const slug =
    BUDGET_CATEGORY_SLUGS[normalized] ?? BUDGET_CATEGORY_SLUGS[category.trim()];
  if (slug && isBudgetCategoryIconKey(slug)) return slug;
  return "fallback";
}

/** Plain-text emoji for toasts, export strings, optional picker prefix. */
export function budgetCategoryEmoji(category: string): string {
  const normalized = normalizeBudgetCategoryForIcon(category);
  return CATEGORY_EMOJI[normalized] ?? CATEGORY_EMOJI[category.trim()] ?? "📋";
}

export function budgetCategoryDisplayLabel(category: string): string {
  return `${budgetCategoryEmoji(category)} ${category}`;
}
