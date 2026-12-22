import { describe, expect, it } from "vitest";

import {
  budgetTransactionCountsTowardRollup,
  budgetTransactionIsInboxHidden,
  isBudgetTransactionTempId,
  monthDateBoundsFromIsoDates,
  monthKeyFromBudgetTransactionDate,
  needsServerCategoryScopedTransactions,
  normalizeBudgetTransactionCategoryFilter,
  periodFromBudgetTransactionDate,
} from "@/lib/captain/budget/budget-transactions-shared";

describe("budgetTransactionCountsTowardRollup", () => {
  it("counts uncleared manual and import rows", () => {
    expect(
      budgetTransactionCountsTowardRollup({
        category: "Groceries",
        cleared: false,
        importHash: null,
      }),
    ).toBe(true);
    expect(
      budgetTransactionCountsTowardRollup({
        category: "Groceries",
        cleared: false,
        importHash: "bankcsv:1",
      }),
    ).toBe(true);
  });

  it("excludes reconciled imports but keeps reconciled manual rows", () => {
    expect(
      budgetTransactionCountsTowardRollup({
        category: "Groceries",
        cleared: true,
        importHash: "bankcsv:1",
      }),
    ).toBe(false);
    expect(
      budgetTransactionCountsTowardRollup({
        category: "Groceries",
        cleared: true,
        importHash: null,
      }),
    ).toBe(true);
  });

  it("hides cleared hashed twins from the inbox", () => {
    expect(
      budgetTransactionIsInboxHidden({
        cleared: true,
        importHash: "reconcile:drop:1",
      }),
    ).toBe(true);
    expect(
      budgetTransactionIsInboxHidden({
        cleared: false,
        importHash: "bankcsv:1",
      }),
    ).toBe(false);
  });

  it("never rolls account transfers into budget actuals", () => {
    expect(
      budgetTransactionCountsTowardRollup({
        category: "Account transfer",
        cleared: false,
        importHash: null,
      }),
    ).toBe(false);
  });

  it("excludes split identity from rollup and lists legs in the inbox", () => {
    expect(
      budgetTransactionCountsTowardRollup({
        category: "Groceries",
        cleared: false,
        importHash: "bankcsv:amazon",
        splitRole: "identity",
      }),
    ).toBe(false);
    expect(
      budgetTransactionIsInboxHidden({
        cleared: false,
        importHash: "bankcsv:amazon",
        splitRole: "identity",
      }),
    ).toBe(true);
    expect(
      budgetTransactionIsInboxHidden({
        cleared: false,
        importHash: null,
        splitRole: "leg",
      }),
    ).toBe(false);
  });
});

describe("periodFromBudgetTransactionDate", () => {
  it("parses calendar month from ISO date", () => {
    expect(periodFromBudgetTransactionDate("2026-07-15")).toEqual({
      year: 2026,
      month: 7,
    });
    expect(periodFromBudgetTransactionDate("bad")).toBeNull();
  });
});

describe("monthDateBoundsFromIsoDates", () => {
  it("covers whole months and skips a gap month in the key set", () => {
    expect(monthKeyFromBudgetTransactionDate("2026-08-19")).toBe("2026-08");
    const bounds = monthDateBoundsFromIsoDates([
      "2026-08-03",
      "2026-10-01",
      "nope",
    ]);
    expect(bounds?.start).toBe("2026-08-01");
    expect(bounds?.end).toBe("2026-10-31");
    expect(bounds?.monthKeys.has("2026-08")).toBe(true);
    expect(bounds?.monthKeys.has("2026-10")).toBe(true);
    expect(bounds?.monthKeys.has("2026-09")).toBe(false);
  });

  it("uses the last calendar day including February in a leap year", () => {
    expect(monthDateBoundsFromIsoDates(["2028-02-10"])).toEqual({
      start: "2028-02-01",
      end: "2028-02-29",
      monthKeys: new Set(["2028-02"]),
    });
    expect(monthDateBoundsFromIsoDates(["2026-02-10"])?.end).toBe("2026-02-28");
  });

  it("returns null without a valid date", () => {
    expect(monthDateBoundsFromIsoDates(["", "nope"])).toBeNull();
  });
});

describe("isBudgetTransactionTempId", () => {
  it("detects offline queue ids", () => {
    expect(isBudgetTransactionTempId("temp-abc")).toBe(true);
    expect(
      isBudgetTransactionTempId("550e8400-e29b-41d4-a716-446655440000"),
    ).toBe(false);
  });
});

describe("needsServerCategoryScopedTransactions", () => {
  it("is true only for Year-All with a category", () => {
    expect(
      needsServerCategoryScopedTransactions({
        yearAll: true,
        category: "Asset Sale Proceeds",
      }),
    ).toBe(true);
    expect(
      needsServerCategoryScopedTransactions({
        yearAll: true,
        category: "  ",
      }),
    ).toBe(false);
    expect(
      needsServerCategoryScopedTransactions({
        yearAll: false,
        category: "Asset Sale Proceeds",
      }),
    ).toBe(false);
    expect(
      needsServerCategoryScopedTransactions({
        yearAll: true,
        category: null,
      }),
    ).toBe(false);
  });
});

describe("normalizeBudgetTransactionCategoryFilter", () => {
  it("trims and drops empty filters", () => {
    expect(normalizeBudgetTransactionCategoryFilter("  Groceries  ")).toBe(
      "Groceries",
    );
    expect(normalizeBudgetTransactionCategoryFilter("")).toBeNull();
    expect(normalizeBudgetTransactionCategoryFilter(null)).toBeNull();
  });
});
