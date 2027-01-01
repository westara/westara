/** Canonical DB category value → message key under budget.categories.* */

export const BUDGET_CATEGORY_SLUGS: Record<string, string> = {
  Rent: "rent",
  Groceries: "groceries",
  Utilities: "utilities",
  "Childcare & School": "childcareSchool",
  Transport: "transport",
  Insurance: "insurance",
  "Health & Medical": "healthMedical",
  "Personal Care": "personalCare",
  Donations: "donations",
  "Entertainment & Sport": "entertainment",
  Entertainment: "entertainment",
  Restaurants: "restaurants",
  Subscriptions: "subscriptions",
  Traveling: "traveling",
  Clothing: "clothing",
  Savings: "savings",
  "Debt Repayment": "debtRepayment",
  "Gifts & Events": "giftsEvents",
  "Home & Repairs": "homeRepairs",
  Projects: "projects",
  Fees: "fees",
  "Account transfer": "accountTransfer",
  Miscellaneous: "miscellaneous",
  Other: "other",
  "Salary — Full-time": "salaryFullTime",
  "Salary — Part-time": "salaryPartTime",
  "Dividends & Interest": "dividendsInterest",
  "Child Benefit": "governmentBenefits",
  "Government Benefits": "governmentBenefits",
  Pension: "governmentBenefits",
  Rente: "governmentBenefits",
  "Capital Returns": "capitalReturns",
  "Other Income": "otherIncome",
  "Transfers In": "transfersIn",
  "Asset Sale Proceeds": "assetSaleProceeds",
  Refunds: "refunds",
};

export function budgetCategoryMessageKey(category: string): string | undefined {
  const trimmed = category.trim();
  const direct = BUDGET_CATEGORY_SLUGS[trimmed];
  if (direct) return direct;
  const canonical = Object.keys(BUDGET_CATEGORY_SLUGS).find(
    (key) => key.toLowerCase() === trimmed.toLowerCase(),
  );
  return canonical ? BUDGET_CATEGORY_SLUGS[canonical] : undefined;
}
