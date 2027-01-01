import { describe, expect, it } from "vitest";

import {
  BUDGET_UNSCHEDULED_RECURRENCE,
  budgetEntryKindLabel,
  budgetEntryRecurrenceDbValue,
  budgetFlowForCategory,
  budgetRecurrenceAmountLabel,
  defaultKindForCategory,
  defaultRecurrenceForCategory,
  excludesFromBudgetTotals,
  isAllowedBudgetCategory,
  isBudgetAccountTransferCategory,
  isBudgetCategoryOption,
  normalizeBudgetCategory,
  normalizeBudgetEntryKind,
  resolveBudgetCategoryDisplayClassification,
  resolveBudgetLineDbIdentity,
  usesRecurrenceSchedule,
} from "@/lib/captain/budget/budget-categories-shared";
import { normalizeBudgetCustomCategories } from "@/lib/captain/budget/budget-custom-categories-shared";

describe("budget-categories-shared", () => {
  it("normalizes legacy category aliases", () => {
    expect(normalizeBudgetCategory("Housing")).toBe("Rent");
    expect(normalizeBudgetCategory("Transport/Fuel/Insurance")).toBe(
      "Transport",
    );
    expect(normalizeBudgetCategory("Restaurant")).toBe("Restaurants");
    expect(normalizeBudgetCategory("Car Insurance")).toBe("Insurance");
    expect(normalizeBudgetCategory("Transfer")).toBe("Account transfer");
    expect(normalizeBudgetCategory("Entertainment")).toBe(
      "Entertainment & Sport",
    );
    expect(normalizeBudgetCategory("Kindergeld", "income")).toBe(
      "Government Benefits",
    );
    expect(normalizeBudgetCategory("Pension", "income")).toBe(
      "Government Benefits",
    );
    expect(normalizeBudgetCategory("Rente", "income")).toBe(
      "Government Benefits",
    );
    expect(normalizeBudgetCategory("Pension", "expense")).toBe("Pension");
    expect(normalizeBudgetCategory("Rente", "expense")).toBe("Rente");
    expect(normalizeBudgetCategory("Kindergeld", "expense")).toBe("Kindergeld");
    expect(budgetFlowForCategory("Pension")).toBe("income");
    expect(budgetFlowForCategory("Rente")).toBe("income");
    expect(defaultKindForCategory("Pension", "income")).toBe("fixed");
    expect(defaultKindForCategory("Rente", "income")).toBe("fixed");
  });

  it("detects new income categories", () => {
    expect(budgetFlowForCategory("Transfers In")).toBe("income");
    expect(budgetFlowForCategory("Asset Sale Proceeds")).toBe("income");
    expect(budgetFlowForCategory("Other")).toBe("expense");
    expect(budgetFlowForCategory("Account transfer")).toBe("expense");
    expect(isBudgetCategoryOption("Account transfer", "income")).toBe(true);
    expect(isBudgetCategoryOption("Account transfer", "expense")).toBe(true);
    expect(isBudgetCategoryOption("Other", "income")).toBe(true);
    expect(isBudgetCategoryOption("Other", "expense")).toBe(true);
    expect(defaultKindForCategory("Account transfer", "income")).toBe(
      "one_time",
    );
    expect(defaultKindForCategory("Insurance")).toBe("fixed");
    expect(defaultRecurrenceForCategory("Insurance")).toBe("monthly");
    expect(usesRecurrenceSchedule("fixed", null)).toBe(false);
    expect(usesRecurrenceSchedule("fixed", "monthly")).toBe(true);
    expect(defaultKindForCategory("Health & Medical")).toBe("variable");
    expect(defaultRecurrenceForCategory("Health & Medical")).toBe("monthly");
    expect(defaultKindForCategory("Personal Care")).toBe("variable");
    expect(defaultRecurrenceForCategory("Personal Care")).toBe("monthly");
    expect(defaultKindForCategory("Dividends & Interest", "income")).toBe(
      "variable",
    );
    expect(defaultRecurrenceForCategory("Dividends & Interest", "income")).toBe(
      "monthly",
    );
    expect(defaultKindForCategory("Restaurants")).toBe("variable");
    expect(defaultKindForCategory("Other", "income")).toBeNull();
    expect(defaultKindForCategory("Other", "expense")).toBeNull();
    expect(defaultRecurrenceForCategory("Other", "income")).toBeNull();
    expect(defaultRecurrenceForCategory("Other", "expense")).toBeNull();
    expect(defaultKindForCategory("Miscellaneous", "expense")).toBe("variable");
    expect(defaultKindForCategory("Capital Returns", "income")).toBe(
      "variable",
    );
    expect(defaultRecurrenceForCategory("Capital Returns", "income")).toBe(
      "monthly",
    );
    expect(budgetFlowForCategory("Capital Returns")).toBe("income");
  });

  it("detects income vs expense flow from category", () => {
    expect(budgetFlowForCategory("Salary — Full-time")).toBe("income");
    expect(budgetFlowForCategory("Groceries")).toBe("expense");
  });

  it("returns default kind from canonical category", () => {
    expect(defaultKindForCategory("Rent")).toBe("fixed");
    expect(defaultKindForCategory("Groceries")).toBe("variable");
  });

  it("uses income-safe entry-kind labels (not expense wording)", () => {
    expect(budgetEntryKindLabel("variable", "income")).toBe("Variable income");
    expect(budgetEntryKindLabel("variable", "expense")).toBe(
      "Flexible spending",
    );
    expect(budgetEntryKindLabel("fixed", "income")).toBe("Fixed income");
    expect(budgetEntryKindLabel("fixed", "expense")).toBe("Fixed bill");
  });

  it("migrates deprecated recurring kind to fixed", () => {
    expect(normalizeBudgetEntryKind("recurring")).toBe("fixed");
    expect(normalizeBudgetEntryKind("one_time")).toBe("one_time");
  });

  it("flags account transfers as excluded from budget totals", () => {
    expect(isBudgetAccountTransferCategory("Account transfer")).toBe(true);
    expect(isBudgetAccountTransferCategory("Transfer")).toBe(true);
    expect(isBudgetAccountTransferCategory("Groceries")).toBe(false);
    expect(excludesFromBudgetTotals({ category: "Account transfer" })).toBe(
      true,
    );
    expect(excludesFromBudgetTotals({ category: "Rent" })).toBe(false);
  });

  it("resolves display classification from category defaults for rollups", () => {
    expect(
      resolveBudgetCategoryDisplayClassification(
        "Rent",
        "expense",
        { entryKind: "variable", recurrence: null },
        { preferCategoryDefaults: true },
      ),
    ).toEqual({ entryKind: "fixed", recurrence: "monthly" });
    expect(
      resolveBudgetCategoryDisplayClassification(
        "Groceries",
        "expense",
        { entryKind: "variable", recurrence: null },
        { preferCategoryDefaults: true },
      ),
    ).toEqual({ entryKind: "variable", recurrence: null });
    expect(
      resolveBudgetCategoryDisplayClassification(
        "Insurance",
        "expense",
        { entryKind: "variable", recurrence: null },
        { preferCategoryDefaults: true },
      ),
    ).toEqual({ entryKind: "fixed", recurrence: "monthly" });
    expect(
      resolveBudgetCategoryDisplayClassification(
        "Cafés",
        "expense",
        { entryKind: "variable", recurrence: null },
        {
          preferCategoryDefaults: true,
          custom: normalizeBudgetCustomCategories([
            {
              label: "Cafés",
              flow: "expense",
              defaultKind: "fixed",
              defaultRecurrence: "yearly",
            },
          ]),
        },
      ),
    ).toEqual({ entryKind: "fixed", recurrence: "yearly" });
  });

  it("labels recurrence amounts by flow", () => {
    expect(budgetRecurrenceAmountLabel("monthly", "expense")).toBe(
      "Planned per month",
    );
    expect(budgetRecurrenceAmountLabel("quarterly", "income")).toBe(
      "Expected per quarter",
    );
  });

  it("allows household custom categories for transactions", () => {
    const custom = normalizeBudgetCustomCategories([
      { label: "Cafés", flow: "expense", defaultKind: "variable" },
    ]);
    expect(isAllowedBudgetCategory("Cafés", "expense", custom)).toBe(true);
    expect(isAllowedBudgetCategory("Unknown", "expense", custom)).toBe(false);
    expect(defaultKindForCategory("Cafés", "expense", custom)).toBe("variable");
  });

  it("fills budget_entries unique-key columns from category defaults", () => {
    expect(resolveBudgetLineDbIdentity("Investing")).toEqual({
      category: "Investing",
      flow: "expense",
      entryKind: "variable",
      recurrence: BUDGET_UNSCHEDULED_RECURRENCE,
    });
    expect(resolveBudgetLineDbIdentity("Rent")).toEqual({
      category: "Rent",
      flow: "expense",
      entryKind: "fixed",
      recurrence: "monthly",
    });
    expect(resolveBudgetLineDbIdentity("Groceries")).toEqual({
      category: "Groceries",
      flow: "expense",
      entryKind: "variable",
      recurrence: BUDGET_UNSCHEDULED_RECURRENCE,
    });
    expect(resolveBudgetLineDbIdentity("Salary — Full-time")).toEqual({
      category: "Salary — Full-time",
      flow: "income",
      entryKind: "fixed",
      recurrence: "monthly",
    });
    expect(resolveBudgetLineDbIdentity("Housing")).toEqual({
      category: "Rent",
      flow: "expense",
      entryKind: "fixed",
      recurrence: "monthly",
    });
    expect(resolveBudgetLineDbIdentity("Gifts & Events")).toEqual({
      category: "Gifts & Events",
      flow: "expense",
      entryKind: "one_time",
      recurrence: BUDGET_UNSCHEDULED_RECURRENCE,
    });
    expect(budgetEntryRecurrenceDbValue("variable", "monthly")).toBe(
      BUDGET_UNSCHEDULED_RECURRENCE,
    );
    expect(budgetEntryRecurrenceDbValue("fixed", "yearly")).toBe("yearly");
    expect(budgetEntryRecurrenceDbValue("fixed", null)).toBe(
      BUDGET_UNSCHEDULED_RECURRENCE,
    );
  });

  it("keeps expense customs named Rente or Pension", () => {
    const custom = normalizeBudgetCustomCategories([
      { label: "Rente", flow: "expense", defaultKind: "variable" },
      { label: "Pension", flow: "expense", defaultKind: "variable" },
    ]);
    expect(isAllowedBudgetCategory("Rente", "expense", custom)).toBe(true);
    expect(isAllowedBudgetCategory("Pension", "expense", custom)).toBe(true);
    expect(defaultKindForCategory("Rente", "expense", custom)).toBe("variable");
  });
});
