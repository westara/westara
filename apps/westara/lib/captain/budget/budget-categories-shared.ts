/**
 * Canonical household budget categories — single source for dropdowns & seeds.
 * Transport = fuel & transit; Insurance = car/home/liability; Health & Medical = clinical care, pharmacy &
 * supplemental health; Personal Care = drugstore, cosmetics, hair & spa.
 */

import type { BudgetCustomCategory } from "@/lib/captain/budget/budget-custom-categories-shared";
import {
  applyPlatformCategoryOverrides,
  type BudgetPlatformCategoryOverride,
  findPlatformCategoryOverride,
} from "@/lib/captain/budget/budget-platform-override-shape-shared";

/** Same cap as normalizeBudgetCustomCategoryLabel. Kept local to avoid a value cycle. */
function customCategoryLabelKey(label: string): string {
  return label.trim().slice(0, 48);
}

function findListedCustomCategory(
  categories: readonly BudgetCustomCategory[],
  label: string,
  flow: BudgetFlow,
): BudgetCustomCategory | undefined {
  const normalized = customCategoryLabelKey(label);
  return categories.find(
    (row) =>
      row.flow === flow && customCategoryLabelKey(row.label) === normalized,
  );
}

export const BUDGET_FLOWS = ["expense", "income"] as const;

export type BudgetFlow = (typeof BUDGET_FLOWS)[number];

export const BUDGET_ENTRY_KINDS = ["fixed", "variable", "one_time"] as const;

export type BudgetEntryKind = (typeof BUDGET_ENTRY_KINDS)[number];

export const BUDGET_RECURRENCES = [
  "monthly",
  "quarterly",
  "half_yearly",
  "yearly",
] as const;

export type BudgetRecurrence = (typeof BUDGET_RECURRENCES)[number];

export type BudgetCategoryOption = {
  value: string;
  /** null = not categorized — no fixed / variable / one-off yet. */
  defaultKind: BudgetEntryKind | null;
  /** null = fixed bill without a billing rhythm, or no kind. */
  defaultRecurrence: BudgetRecurrence | null;
  /** Short helper shown under the select */
  hint: string;
};

/** Canonical catch-all on both flows — UI "Not categorized". */
export const UNCATEGORIZED_BUDGET_CATEGORY = "Other";

/** Household income sources — separate from expense categories. */
export const BUDGET_INCOME_CATEGORY_OPTIONS: readonly BudgetCategoryOption[] = [
  {
    value: "Salary — Full-time",
    defaultKind: "fixed",
    defaultRecurrence: "monthly",
    hint: "Primary earner net pay",
  },
  {
    value: "Salary — Part-time",
    defaultKind: "fixed",
    defaultRecurrence: "monthly",
    hint: "Secondary job or reduced hours",
  },
  {
    value: "Dividends & Interest",
    defaultKind: "variable",
    defaultRecurrence: "monthly",
    hint: "Lumpy payouts from savings, ETFs, or interest — timing varies",
  },
  {
    value: "Government Benefits",
    defaultKind: "fixed",
    defaultRecurrence: "monthly",
    hint: "Child benefit, pension, unemployment, housing aid, and other government support",
  },
  {
    value: "Capital Returns",
    defaultKind: "variable",
    defaultRecurrence: "monthly",
    hint: "Lumpy investment income — trading gains, irregular payouts",
  },
  {
    value: "Other Income",
    defaultKind: "one_time",
    defaultRecurrence: "monthly",
    hint: "Bonus, side gig, or leftover income that is not a named source",
  },
  {
    value: "Transfers In",
    defaultKind: "one_time",
    defaultRecurrence: "monthly",
    hint: "Family settlements, reimbursements — real inflows",
  },
  {
    value: "Account transfer",
    defaultKind: "one_time",
    defaultRecurrence: "monthly",
    hint: "Internal moves, card funding, family SEPA in — not real income",
  },
  {
    value: "Asset Sale Proceeds",
    defaultKind: "one_time",
    defaultRecurrence: "monthly",
    hint: "Stock sales, property, other asset disposals",
  },
  {
    value: "Refunds",
    defaultKind: "one_time",
    defaultRecurrence: "monthly",
    hint: "Merchant refunds, tax repayments, chargebacks",
  },
  {
    value: UNCATEGORIZED_BUDGET_CATEGORY,
    defaultKind: null,
    defaultRecurrence: null,
    hint: "Income that does not fit any other category",
  },
] as const;

export const BUDGET_EXPENSE_CATEGORY_OPTIONS: readonly BudgetCategoryOption[] =
  [
    {
      value: "Rent",
      defaultKind: "fixed",
      defaultRecurrence: "monthly",
      hint: "Warm rent, lease",
    },
    {
      value: "Groceries",
      defaultKind: "variable",
      defaultRecurrence: "monthly",
      hint: "Food & household consumables",
    },
    {
      value: "Utilities",
      defaultKind: "fixed",
      defaultRecurrence: "monthly",
      hint: "Power, gas, water, internet",
    },
    {
      value: "Childcare & School",
      defaultKind: "fixed",
      defaultRecurrence: "monthly",
      hint: "Kita, school, activities",
    },
    {
      value: "Transport",
      defaultKind: "variable",
      defaultRecurrence: "monthly",
      hint: "Fuel, parking, transit passes",
    },
    {
      value: "Insurance",
      defaultKind: "fixed",
      defaultRecurrence: "monthly",
      hint: "Car, home, liability — monthly accrual; switch to yearly if billed annually",
    },
    {
      value: "Health & Medical",
      defaultKind: "variable",
      defaultRecurrence: "monthly",
      hint: "Doctors, dentists, pharmacy, medical aids, supplemental health",
    },
    {
      value: "Personal Care",
      defaultKind: "variable",
      defaultRecurrence: "monthly",
      hint: "Drugstore, skincare, cosmetics, haircuts, spa",
    },
    {
      value: "Donations",
      defaultKind: "variable",
      defaultRecurrence: "monthly",
      hint: "Church, charity — amount can vary",
    },
    {
      value: "Entertainment & Sport",
      defaultKind: "variable",
      defaultRecurrence: "monthly",
      hint: "Cinema, sport, hobbies — not dining out",
    },
    {
      value: "Restaurants",
      defaultKind: "variable",
      defaultRecurrence: "monthly",
      hint: "Dining out, cafés, takeaway meals",
    },
    {
      value: "Subscriptions",
      defaultKind: "fixed",
      defaultRecurrence: "monthly",
      hint: "Streaming, apps, memberships, mobile plans",
    },
    {
      value: "Traveling",
      defaultKind: "variable",
      defaultRecurrence: "monthly",
      hint: "Flights, hotels, holiday trips",
    },
    {
      value: "Clothing",
      defaultKind: "variable",
      defaultRecurrence: "monthly",
      hint: "Family wardrobe",
    },
    {
      value: "Savings",
      defaultKind: "variable",
      defaultRecurrence: "monthly",
      hint: "Emergency fund, reserves",
    },
    {
      value: "Debt Repayment",
      defaultKind: "fixed",
      defaultRecurrence: "monthly",
      hint: "Loans, credit lines",
    },
    {
      value: "Gifts & Events",
      defaultKind: "one_time",
      defaultRecurrence: "monthly",
      hint: "Birthdays, holidays, celebrations",
    },
    {
      value: "Home & Repairs",
      defaultKind: "one_time",
      defaultRecurrence: "monthly",
      hint: "Appliances, maintenance",
    },
    {
      value: "Projects",
      defaultKind: "one_time",
      defaultRecurrence: "monthly",
      hint: "Renovation, equipment, larger one-off builds",
    },
    {
      value: "Fees",
      defaultKind: "variable",
      defaultRecurrence: "monthly",
      hint: "Bank charges, card fees, service fees",
    },
    {
      value: "Account transfer",
      defaultKind: "variable",
      defaultRecurrence: "monthly",
      hint: "Credit card bill, internal moves, family SEPA — not consumption",
    },
    {
      value: "Miscellaneous",
      defaultKind: "variable",
      defaultRecurrence: "monthly",
      hint: "Small items — pets, postage, odds and ends",
    },
    {
      value: UNCATEGORIZED_BUDGET_CATEGORY,
      defaultKind: null,
      defaultRecurrence: null,
      hint: "Not categorized yet — last resort when nothing else fits",
    },
  ] as const;

/** @deprecated Use BUDGET_EXPENSE_CATEGORY_OPTIONS */
export const BUDGET_CATEGORY_OPTIONS = BUDGET_EXPENSE_CATEGORY_OPTIONS;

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
  Subscriptions: "Subscriptions",
  Transfer: "Account transfer",
  "Account Transfer": "Account transfer",
  "Bank fees": "Fees",
  Fee: "Fees",
  Project: "Projects",
  "Car Insurance": "Insurance",
  Insurance: "Insurance",
  Entertainment: "Entertainment & Sport",
  "Income Other": "Other",
};

/** Kindergeld / Rente / Pension — income only; expense customs keep the label. */
const INCOME_CATEGORY_ALIASES: Record<string, string> = {
  "Child Benefit": "Government Benefits",
  Kindergeld: "Government Benefits",
  Pension: "Government Benefits",
  Rente: "Government Benefits",
};

function aliasBudgetCategory(category: string, flow: BudgetFlow): string {
  const trimmed = category.trim();
  if (flow === "income") {
    return (
      INCOME_CATEGORY_ALIASES[trimmed] ??
      LEGACY_CATEGORY_ALIASES[trimmed] ??
      trimmed
    );
  }
  return LEGACY_CATEGORY_ALIASES[trimmed] ?? trimmed;
}

export function isIncomeBudgetCategoryAlias(category: string): boolean {
  return Object.hasOwn(INCOME_CATEGORY_ALIASES, category.trim());
}

export function isUncategorizedBudgetCategory(category: string): boolean {
  const trimmed = category.trim();
  const normalized = LEGACY_CATEGORY_ALIASES[trimmed] ?? trimmed;
  return normalized === UNCATEGORIZED_BUDGET_CATEGORY;
}

/**
 * Internal moves — listed on Actuals Alle, excluded from Einnahmen, Ausgaben,
 * and every budget total.
 */
export const BUDGET_ACCOUNT_TRANSFER_CATEGORY = "Account transfer" as const;

/**
 * System category "Bargeld ausgegeben" (Portemonnaie). A stable key, not a
 * picker option: the label comes from messages `cash.categoryName`. Counts
 * as spending (unlike Account transfer), so cash booked here leaves the wallet.
 */
export const BUDGET_CASH_SPENT_CATEGORY = "cash_spent" as const;

export function isBudgetCashSpentCategory(category: string): boolean {
  return category.trim() === BUDGET_CASH_SPENT_CATEGORY;
}

/** Stored labels that still mean Kontotransfer, including legacy aliases. */
export const BUDGET_ACCOUNT_TRANSFER_STORED_CATEGORIES = [
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
  "Transfer",
  "Account Transfer",
] as const;

/** Category labels shared by expense and income lists — flow must be set explicitly. */
const AMBIGUOUS_BUDGET_CATEGORIES = new Set([
  "Other",
  BUDGET_ACCOUNT_TRANSFER_CATEGORY,
]);

/** Credit card settlements, internal moves, family SEPA — not real income or spending. */
export function isBudgetAccountTransferCategory(category: string): boolean {
  const trimmed = category.trim();
  const normalized = LEGACY_CATEGORY_ALIASES[trimmed] ?? trimmed;
  return normalized === BUDGET_ACCOUNT_TRANSFER_CATEGORY;
}

/** Rows that must not affect income, spending, net, or envelope math. */
export function excludesFromBudgetTotals(row: { category: string }): boolean {
  return isBudgetAccountTransferCategory(row.category);
}

export function budgetCategoryOptionsForFlow(
  flow: BudgetFlow,
  platform: readonly BudgetPlatformCategoryOverride[] = [],
): readonly BudgetCategoryOption[] {
  const base =
    flow === "income"
      ? BUDGET_INCOME_CATEGORY_OPTIONS
      : BUDGET_EXPENSE_CATEGORY_OPTIONS;
  if (platform.length === 0) return base;
  return applyPlatformCategoryOverrides(base, flow, platform);
}

export function normalizeBudgetCategory(
  category: string,
  flow: BudgetFlow = "expense",
): string {
  const normalized = aliasBudgetCategory(category, flow);
  if (isBudgetCategoryOption(normalized, flow)) return normalized;
  if (flow === "expense" && isBudgetCategoryOption(normalized, "income")) {
    return normalized;
  }
  return normalized;
}

export function isBudgetCategoryOption(
  value: string,
  flow: BudgetFlow = "expense",
): boolean {
  return budgetCategoryOptionsForFlow(flow).some(
    (option) => option.value === value,
  );
}

/** Built-in or household-defined category — required for transactions & rules. */
export function isAllowedBudgetCategory(
  value: string,
  flow: BudgetFlow,
  custom: readonly BudgetCustomCategory[] = [],
): boolean {
  const normalized = normalizeBudgetCategory(value, flow);
  if (flow === "expense" && isBudgetCashSpentCategory(normalized)) return true;
  if (isBudgetCategoryOption(normalized, flow)) return true;
  return findListedCustomCategory(custom, normalized, flow) != null;
}

export function budgetFlowForCategory(category: string): BudgetFlow {
  const trimmed = category.trim();
  if (isIncomeBudgetCategoryAlias(trimmed)) return "income";
  const normalized = LEGACY_CATEGORY_ALIASES[trimmed] ?? trimmed;
  if (AMBIGUOUS_BUDGET_CATEGORIES.has(normalized)) return "expense";
  if (isBudgetCategoryOption(normalized, "income")) return "income";
  return "expense";
}

export function defaultKindForCategory(
  category: string,
  flow?: BudgetFlow,
  custom: readonly BudgetCustomCategory[] = [],
  platform: readonly BudgetPlatformCategoryOverride[] = [],
): BudgetEntryKind | null {
  const resolvedFlow = flow ?? budgetFlowForCategory(category);
  const normalized = normalizeBudgetCategory(category, resolvedFlow);
  const customRow = findListedCustomCategory(custom, normalized, resolvedFlow);
  if (customRow) return customRow.defaultKind;
  const platformRow = findPlatformCategoryOverride(
    platform,
    normalized,
    resolvedFlow,
  );
  if (platformRow?.defaultKind) return platformRow.defaultKind;
  const option = budgetCategoryOptionsForFlow(resolvedFlow, platform).find(
    (row) => row.value === normalized,
  );
  if (!option) return "variable";
  return option.defaultKind;
}

/** @deprecated DB rows may still say recurring until migrated */
export function normalizeBudgetEntryKind(kind: string): BudgetEntryKind {
  if (kind === "fixed" || kind === "variable" || kind === "one_time") {
    return kind;
  }
  if (kind === "recurring") return "fixed";
  return "one_time";
}

export function isFixedBudgetKind(kind: BudgetEntryKind): boolean {
  return kind === "fixed";
}

/** Fixed bills use a schedule when recurrence is set; null = no rhythm. */
export function usesRecurrenceSchedule(
  kind: BudgetEntryKind | null,
  recurrence?: BudgetRecurrence | null,
): boolean {
  if (kind !== "fixed") return false;
  if (recurrence === null) return false;
  return true;
}

export function defaultRecurrenceForCategory(
  category: string,
  flow?: BudgetFlow,
  custom: readonly BudgetCustomCategory[] = [],
  platform: readonly BudgetPlatformCategoryOverride[] = [],
): BudgetRecurrence | null {
  const resolvedFlow = flow ?? budgetFlowForCategory(category);
  const normalized = normalizeBudgetCategory(category, resolvedFlow);
  const customRow = findListedCustomCategory(custom, normalized, resolvedFlow);
  if (customRow) {
    return customRow.defaultKind === "fixed"
      ? customRow.defaultRecurrence
      : "monthly";
  }
  const platformRow = findPlatformCategoryOverride(
    platform,
    normalized,
    resolvedFlow,
  );
  if (platformRow && platformRow.defaultRecurrence !== undefined) {
    const kind =
      platformRow.defaultKind ??
      defaultKindForCategory(category, resolvedFlow, custom, platform);
    if (!kind) return null;
    return kind === "fixed" ? platformRow.defaultRecurrence : "monthly";
  }
  const option = budgetCategoryOptionsForFlow(resolvedFlow, platform).find(
    (row) => row.value === normalized,
  );
  if (!option) return "monthly";
  if (!option.defaultKind) return null;
  if (option.defaultKind !== "fixed") return "monthly";
  return option.defaultRecurrence;
}

/** Display kind/recurrence for actuals rollup rows (pooled txs use variable markers). */
export function resolveBudgetCategoryDisplayClassification(
  category: string,
  flow: BudgetFlow,
  row: { entryKind: BudgetEntryKind; recurrence: BudgetRecurrence | null },
  options?: {
    preferCategoryDefaults?: boolean;
    custom?: readonly BudgetCustomCategory[];
    platform?: readonly BudgetPlatformCategoryOverride[];
  },
): { entryKind: BudgetEntryKind; recurrence: BudgetRecurrence | null } {
  if (!options?.preferCategoryDefaults) {
    return { entryKind: row.entryKind, recurrence: row.recurrence };
  }
  const custom = options.custom ?? [];
  const platform = options.platform ?? [];
  const entryKind = defaultKindForCategory(category, flow, custom, platform);
  if (!entryKind) {
    return { entryKind: row.entryKind, recurrence: row.recurrence };
  }
  return {
    entryKind,
    recurrence:
      entryKind === "fixed"
        ? defaultRecurrenceForCategory(category, flow, custom, platform)
        : null,
  };
}

/** Stored when the row has no billing rhythm (variable, one-time, unscheduled fixed). */
export const BUDGET_UNSCHEDULED_RECURRENCE = "";

/**
 * Recurrence column for `budget_entries_recurrence_check`:
 * variable/one_time → ''; fixed → monthly/quarterly/half_yearly/yearly (or '' if unscheduled).
 */
export function budgetEntryRecurrenceDbValue(
  entryKind: BudgetEntryKind,
  recurrence?: BudgetRecurrence | null,
): string {
  if (entryKind !== "fixed") return BUDGET_UNSCHEDULED_RECURRENCE;
  if (recurrence === null) return BUDGET_UNSCHEDULED_RECURRENCE;
  return recurrence ?? "monthly";
}

export type BudgetLineDbIdentity = {
  category: string;
  flow: BudgetFlow;
  entryKind: BudgetEntryKind;
  recurrence: string;
};

/**
 * Unique-key columns for a budget_entries row from a category label.
 * Workbook Budget tabs omit flow/kind/recurrence — fill from catalog defaults.
 * Unknown labels (template "Investing") are expense + variable + unscheduled.
 */
export function resolveBudgetLineDbIdentity(
  category: string,
  options?: {
    flow?: BudgetFlow;
    entryKind?: BudgetEntryKind | null;
    recurrence?: BudgetRecurrence | null;
    custom?: readonly BudgetCustomCategory[];
    platform?: readonly BudgetPlatformCategoryOverride[];
  },
): BudgetLineDbIdentity {
  const custom = options?.custom ?? [];
  const platform = options?.platform ?? [];
  const flow = options?.flow ?? budgetFlowForCategory(category);
  const normalized = normalizeBudgetCategory(category, flow);
  const entryKind =
    options?.entryKind ??
    defaultKindForCategory(normalized, flow, custom, platform) ??
    "variable";
  const recurrenceInput =
    options && Object.hasOwn(options, "recurrence")
      ? options.recurrence
      : defaultRecurrenceForCategory(normalized, flow, custom, platform);
  return {
    category: normalized,
    flow,
    entryKind,
    recurrence: budgetEntryRecurrenceDbValue(entryKind, recurrenceInput),
  };
}

export function budgetFlowLabel(flow: BudgetFlow): string {
  return flow === "income" ? "Income" : "Expense";
}

export function isBudgetRecurrence(value: string): value is BudgetRecurrence {
  return (BUDGET_RECURRENCES as readonly string[]).includes(value);
}

/** English fallback labels — prefer i18n `entryKind.*` via useBudgetCopy. */
export function budgetEntryKindLabel(
  kind: BudgetEntryKind,
  flow: BudgetFlow = "expense",
): string {
  if (flow === "income") {
    switch (kind) {
      case "fixed":
        return "Fixed income";
      case "variable":
        return "Variable income";
      case "one_time":
        return "One-off";
    }
  }
  switch (kind) {
    case "fixed":
      return "Fixed bill";
    case "variable":
      return "Flexible spending";
    case "one_time":
      return "One-off";
  }
}

export function budgetRecurrenceLabel(recurrence: BudgetRecurrence): string {
  switch (recurrence) {
    case "monthly":
      return "Monthly";
    case "quarterly":
      return "Quarterly";
    case "half_yearly":
      return "Half-yearly";
    case "yearly":
      return "Yearly";
  }
}

/** Label for the planned amount field (per billing period). */
export function budgetRecurrenceAmountLabel(
  recurrence: BudgetRecurrence,
  flow: BudgetFlow = "expense",
): string {
  const prefix = flow === "income" ? "Expected" : "Planned";
  switch (recurrence) {
    case "monthly":
      return `${prefix} per month`;
    case "quarterly":
      return `${prefix} per quarter`;
    case "half_yearly":
      return `${prefix} per half-year`;
    case "yearly":
      return `${prefix} per year`;
  }
}

/** Months between occurrences (monthly = single month only). */
export const BUDGET_RECURRENCE_INTERVAL: Record<BudgetRecurrence, number> = {
  monthly: 1,
  quarterly: 3,
  half_yearly: 6,
  yearly: 12,
};

export const BUDGET_EXPENSE_CATEGORY_VALUES =
  BUDGET_EXPENSE_CATEGORY_OPTIONS.map((option) => option.value);

export const BUDGET_INCOME_CATEGORY_VALUES = BUDGET_INCOME_CATEGORY_OPTIONS.map(
  (option) => option.value,
);

/** @deprecated Use BUDGET_EXPENSE_CATEGORY_VALUES */
export const BUDGET_CATEGORY_VALUES = BUDGET_EXPENSE_CATEGORY_VALUES;
