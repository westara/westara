/**
 * Budget subcategory catalogue.
 *
 * Ops can preview the tree and store a rollout mode. Captains still book
 * one category. Glyphs and colours are the parent category's.
 * Labels live under budget.subcategories.{key}.
 */

import {
  BUDGET_CATEGORY_ICON_KEYS,
  type BudgetCategoryIconKey,
} from "@/lib/captain/budget/budget-category-icons-shared";
import { BUDGET_CATEGORY_SLUGS } from "@/lib/captain/budget/budget-category-slugs";

export const BUDGET_SUBCATEGORY_ROLLOUT_MODES = [
  "off",
  "householdOptIn",
  "all",
] as const;

export type BudgetSubcategoryRolloutMode =
  (typeof BUDGET_SUBCATEGORY_ROLLOUT_MODES)[number];

/** Built-in categories that stay a single level. */
export const BUDGET_CATEGORIES_WITHOUT_SUBCATEGORIES = [
  "Other",
  "Transfers In",
  "Account transfer",
  "Asset Sale Proceeds",
] as const;

const ICON_KEYS = new Set<string>(BUDGET_CATEGORY_ICON_KEYS);

type SourceRow = readonly [key: string, parent: string, art9: boolean];

/**
 * Order is the proposal list. `art9` marks a protected sub, including
 * sick pay and a health-insurer refund under parents that are not protected.
 */
const SOURCE: readonly SourceRow[] = [
  ["rentCold", "Rent", false],
  ["rentHoa", "Rent", false],
  ["rentParking", "Rent", false],
  ["utilitiesPower", "Utilities", false],
  ["utilitiesHeat", "Utilities", false],
  ["utilitiesWater", "Utilities", false],
  ["utilitiesBroadcast", "Utilities", false],
  ["homeTrades", "Home & Repairs", false],
  ["homeFurniture", "Home & Repairs", false],
  ["homeGarden", "Home & Repairs", false],
  ["homeHousehold", "Home & Repairs", false],
  ["projectsRenovation", "Projects", false],
  ["projectsFitOut", "Projects", false],
  ["transportFuel", "Transport", false],
  ["transportTransit", "Transport", false],
  ["transportParking", "Transport", false],
  ["transportWorkshop", "Transport", false],
  ["transportVehicleTax", "Transport", false],
  ["transportTaxi", "Transport", false],
  ["insuranceLiability", "Insurance", false],
  ["insuranceContents", "Insurance", false],
  ["insuranceVehicle", "Insurance", false],
  ["insuranceLife", "Insurance", false],
  ["subscriptionsMedia", "Subscriptions", false],
  ["subscriptionsTelecom", "Subscriptions", false],
  ["subscriptionsSoftware", "Subscriptions", false],
  ["subscriptionsPress", "Subscriptions", false],
  ["feesAccount", "Fees", false],
  ["feesInterest", "Fees", false],
  ["feesTax", "Fees", false],
  ["feesFines", "Fees", false],
  ["groceriesSupermarket", "Groceries", false],
  ["groceriesMarket", "Groceries", false],
  ["restaurantsDining", "Restaurants", false],
  ["restaurantsCafe", "Restaurants", false],
  ["restaurantsDelivery", "Restaurants", false],
  ["restaurantsCanteen", "Restaurants", false],
  ["clothingApparel", "Clothing", false],
  ["clothingShoes", "Clothing", false],
  ["clothingAccessories", "Clothing", false],
  ["entertainmentSport", "Entertainment & Sport", false],
  ["entertainmentHobbies", "Entertainment & Sport", false],
  ["entertainmentCulture", "Entertainment & Sport", false],
  ["entertainmentMedia", "Entertainment & Sport", false],
  ["travelStay", "Traveling", false],
  ["travelLongHaul", "Traveling", false],
  ["travelCar", "Traveling", false],
  ["travelLocal", "Traveling", false],
  ["childcareDaycare", "Childcare & School", false],
  ["childcareSupplies", "Childcare & School", false],
  ["childcareTutoring", "Childcare & School", false],
  ["childcareAllowance", "Childcare & School", false],
  ["giftsPresents", "Gifts & Events", false],
  ["giftsParties", "Gifts & Events", false],
  ["giftsOccasions", "Gifts & Events", false],
  ["healthClinician", "Health & Medical", true],
  ["healthPharmacy", "Health & Medical", true],
  ["healthAids", "Health & Medical", true],
  ["healthTopUp", "Health & Medical", true],
  ["personalCareDrugstore", "Personal Care", false],
  ["personalCareGrooming", "Personal Care", false],
  ["personalCareWellness", "Personal Care", false],
  ["donationsCharity", "Donations", true],
  ["donationsSponsorship", "Donations", true],
  ["donationsOther", "Donations", true],
  ["savingsBuffer", "Savings", false],
  ["savingsPlan", "Savings", false],
  ["savingsRetirement", "Savings", false],
  ["debtInstallment", "Debt Repayment", false],
  ["debtMortgage", "Debt Repayment", false],
  ["debtCard", "Debt Repayment", false],
  ["debtPrivate", "Debt Repayment", false],
  ["miscPets", "Miscellaneous", false],
  ["miscPostage", "Miscellaneous", false],
  ["salaryPay", "Salary — Full-time", false],
  ["salaryBonus", "Salary — Full-time", false],
  ["salaryPartTime", "Salary — Part-time", false],
  ["salaryMiniJob", "Salary — Part-time", false],
  ["salarySideJob", "Salary — Part-time", false],
  ["incomeDividends", "Dividends & Interest", false],
  ["incomeInterest", "Dividends & Interest", false],
  ["benefitsChild", "Government Benefits", false],
  ["benefitsParent", "Government Benefits", false],
  ["benefitsPension", "Government Benefits", false],
  ["benefitsUnemployment", "Government Benefits", false],
  ["benefitsSick", "Government Benefits", true],
  ["capitalGains", "Capital Returns", false],
  ["capitalRent", "Capital Returns", false],
  ["otherSale", "Other Income", false],
  ["otherSupport", "Other Income", false],
  ["otherGiftsIn", "Other Income", false],
  ["refundTax", "Refunds", false],
  ["refundMerchant", "Refunds", false],
  ["refundInsurance", "Refunds", false],
  ["refundHealth", "Refunds", true],
];

export type BudgetSubcategory = {
  key: string;
  /** Canonical parent category stored on bookings today. */
  parent: string;
  /** Parent icon key. Subs do not have their own glyphs yet. */
  glyph: BudgetCategoryIconKey;
  art9: boolean;
  /** Message key under budget.subcategories.* */
  labelKey: string;
};

function glyphForParent(parent: string): BudgetCategoryIconKey {
  const slug = BUDGET_CATEGORY_SLUGS[parent];
  if (slug && ICON_KEYS.has(slug)) return slug as BudgetCategoryIconKey;
  return "fallback";
}

export const BUDGET_SUBCATEGORIES: readonly BudgetSubcategory[] = SOURCE.map(
  ([key, parent, art9]) => ({
    key,
    parent,
    glyph: glyphForParent(parent),
    art9,
    labelKey: key,
  }),
);

/** Keys from before Personal Care existed. They still resolve. */
const MOVED_SUBCATEGORY_KEYS: Readonly<Record<string, string>> = {
  miscGrooming: "personalCareGrooming",
  groceriesDrugstore: "personalCareDrugstore",
};

/** Key in use today for a key that may be an older one. */
export function currentBudgetSubcategoryKey(key: string): string {
  const trimmed = key.trim();
  return Object.hasOwn(MOVED_SUBCATEGORY_KEYS, trimmed)
    ? (MOVED_SUBCATEGORY_KEYS[trimmed] ?? trimmed)
    : trimmed;
}

const BY_KEY = new Map(BUDGET_SUBCATEGORIES.map((row) => [row.key, row]));

export function findBudgetSubcategory(
  key: string,
): BudgetSubcategory | undefined {
  return BY_KEY.get(currentBudgetSubcategoryKey(key));
}

export function budgetSubcategoriesForParent(
  parent: string,
): readonly BudgetSubcategory[] {
  return BUDGET_SUBCATEGORIES.filter((row) => row.parent === parent);
}

export function budgetSubcategoryGroups(): {
  parent: string;
  items: BudgetSubcategory[];
}[] {
  const groups: { parent: string; items: BudgetSubcategory[] }[] = [];
  for (const item of BUDGET_SUBCATEGORIES) {
    const last = groups.at(-1);
    if (last?.parent === item.parent) last.items.push(item);
    else groups.push({ parent: item.parent, items: [item] });
  }
  return groups;
}

export function normalizeBudgetSubcategoryRollout(
  raw: unknown,
): BudgetSubcategoryRolloutMode {
  if (
    typeof raw === "string" &&
    (BUDGET_SUBCATEGORY_ROLLOUT_MODES as readonly string[]).includes(raw)
  ) {
    return raw as BudgetSubcategoryRolloutMode;
  }
  return "off";
}
