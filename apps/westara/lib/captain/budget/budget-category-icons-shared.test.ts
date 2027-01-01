import { describe, expect, it } from "vitest";

import {
  budgetCategoryEmoji,
  normalizeBudgetCategoryForIcon,
  resolveBudgetCategoryIconKey,
} from "@/lib/captain/budget/budget-category-icons-shared";

describe("resolveBudgetCategoryIconKey", () => {
  it("maps built-in expense categories", () => {
    expect(resolveBudgetCategoryIconKey("Rent")).toBe("rent");
    expect(resolveBudgetCategoryIconKey("Entertainment & Sport")).toBe(
      "entertainment",
    );
    expect(resolveBudgetCategoryIconKey("Account transfer")).toBe(
      "accountTransfer",
    );
  });

  it("maps income categories", () => {
    expect(resolveBudgetCategoryIconKey("Salary — Full-time")).toBe(
      "salaryFullTime",
    );
    expect(resolveBudgetCategoryIconKey("Dividends & Interest")).toBe(
      "dividendsInterest",
    );
  });

  it("resolves legacy aliases", () => {
    expect(resolveBudgetCategoryIconKey("Food")).toBe("groceries");
    expect(resolveBudgetCategoryIconKey("Kindergeld")).toBe(
      "governmentBenefits",
    );
    expect(resolveBudgetCategoryIconKey("Pension")).toBe("governmentBenefits");
    expect(resolveBudgetCategoryIconKey("Rente")).toBe("governmentBenefits");
    expect(resolveBudgetCategoryIconKey("Entertainment")).toBe("entertainment");
  });

  it("maps system cash_spent to its dedicated banknote glyph", () => {
    expect(resolveBudgetCategoryIconKey("cash_spent")).toBe("cashSpent");
  });

  it("falls back for custom labels", () => {
    expect(resolveBudgetCategoryIconKey("Yacht club")).toBe("fallback");
    expect(resolveBudgetCategoryIconKey("")).toBe("fallback");
  });
});

describe("budgetCategoryEmoji", () => {
  it("returns mapped emoji and alias-aware fallback", () => {
    expect(budgetCategoryEmoji("Rent")).toBe("🏠");
    expect(budgetCategoryEmoji("Food")).toBe("🛒");
    expect(budgetCategoryEmoji("Unknown XYZ")).toBe("📋");
  });
});

describe("normalizeBudgetCategoryForIcon", () => {
  it("trims and aliases", () => {
    expect(normalizeBudgetCategoryForIcon("  Housing  ")).toBe("Rent");
  });
});
