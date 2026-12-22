import { describe, expect, it } from "vitest";

import {
  budgetLookbackRange,
  budgetMonthStartIso,
  budgetNextMonthStartIso,
  budgetNextYearStartIso,
  budgetTransactionBucketFromDate,
  budgetTransactionLoadNeedsExplicitScope,
  budgetTxNum,
  budgetYearStartIso,
  collectRollupBucket,
  isBudgetIsoDate,
  lastDayOfBudgetMonth,
  legacyBucketMigrationImportHash,
  mapBudgetTransactionRow,
  rollupBucketKey,
  rollupBucketPeriodKey,
} from "@/lib/captain/budget/budget-transactions-map-shared";

describe("budget-transactions-map-shared", () => {
  it("parses finite amounts", () => {
    expect(budgetTxNum("12.5")).toBe(12.5);
    expect(budgetTxNum(3)).toBe(3);
    expect(budgetTxNum("nope")).toBeNull();
    expect(budgetTxNum(null)).toBeNull();
  });

  it("maps db rows to client rows", () => {
    const row = mapBudgetTransactionRow({
      id: "t1",
      userId: "user-1",
      date: "2026-03-01",
      payee: "Shop",
      amount: "42.00",
      flow: "expense",
      category: "groceries",
      notes: null,
      accountId: null,
      importHash: null,
      cleared: false,
      transferPairId: null,
      createdAt: new Date("2026-03-01T12:00:00Z"),
      updatedAt: new Date("2026-03-01T12:00:00Z"),
    });
    expect(row.amount).toBe(42);
    expect(row.userId).toBe("user-1");
    expect(row.flow).toBe("expense");
    expect(row.payee).toBe("Shop");
    expect(row.createdAt).toContain("2026-03-01");
    expect(row.splitRole).toBeNull();
    expect(row.splitParentId).toBeNull();
    expect(row.splitLegCount).toBeNull();
  });

  it("maps a hidden sealed payee to an empty string", () => {
    const row = mapBudgetTransactionRow({
      id: "t2",
      date: "2026-03-01",
      payee: null,
      amount: "1.00",
      flow: "expense",
      category: "groceries",
      notes: null,
      accountId: null,
      importHash: "bankcsv:1",
      cleared: false,
      transferPairId: null,
      createdAt: new Date("2026-03-01T12:00:00Z"),
      updatedAt: new Date("2026-03-01T12:00:00Z"),
    });
    expect(row.payee).toBe("");
  });

  it("builds rollup bucket keys and periods", () => {
    expect(rollupBucketKey("2026-03-01", "groceries", "expense")).toBe(
      "2026-03-01|groceries|expense",
    );
    expect(lastDayOfBudgetMonth(2026, 2)).toBe("2026-02-28");
    expect(budgetMonthStartIso(2026, 2)).toBe("2026-02-01");
    expect(budgetNextMonthStartIso(2026, 2)).toBe("2026-03-01");
    expect(budgetNextMonthStartIso(2026, 12)).toBe("2027-01-01");
    expect(budgetYearStartIso(2026)).toBe("2026-01-01");
    expect(budgetNextYearStartIso(2026)).toBe("2027-01-01");
    expect(legacyBucketMigrationImportHash(2026, 3, "rent", "expense")).toBe(
      "legacy-bucket:2026:3:rent:expense",
    );
    expect(rollupBucketPeriodKey(2026, 3, "rent", "expense")).toBe(
      "2026:3:rent:expense",
    );
  });

  it("collects unique rollup buckets and parses date buckets", () => {
    const buckets = new Map<
      string,
      { date: string; category: string; flow: "income" | "expense" }
    >();
    collectRollupBucket(buckets, {
      date: "2026-03-01",
      category: "salary",
      flow: "income",
    });
    collectRollupBucket(buckets, {
      date: "2026-03-01",
      category: "salary",
      flow: "income",
    });
    expect(buckets.size).toBe(1);
    expect(
      budgetTransactionBucketFromDate("2026-03-15", "groceries", "expense"),
    ).toEqual({
      year: 2026,
      month: 3,
      category: "groceries",
      flow: "expense",
    });
    expect(
      budgetTransactionBucketFromDate("bad", "groceries", "expense"),
    ).toBeNull();
  });

  it("builds an inclusive lookback range through as-of", () => {
    expect(isBudgetIsoDate("2026-03-31")).toBe(true);
    expect(isBudgetIsoDate("2026-3-31")).toBe(false);
    expect(budgetLookbackRange("2026-03-31", 365)).toEqual({
      from: "2025-04-01",
      toExclusive: "2026-04-01",
    });
    expect(budgetLookbackRange("bad", 365)).toBeNull();
  });

  it("requires year, from, or unbounded before dumping actuals", () => {
    expect(budgetTransactionLoadNeedsExplicitScope(undefined)).toBe(true);
    expect(budgetTransactionLoadNeedsExplicitScope({})).toBe(true);
    expect(budgetTransactionLoadNeedsExplicitScope({ from: "nope" })).toBe(
      true,
    );
    expect(budgetTransactionLoadNeedsExplicitScope({ year: 2026 })).toBe(false);
    expect(
      budgetTransactionLoadNeedsExplicitScope({ from: "2026-01-01" }),
    ).toBe(false);
    expect(budgetTransactionLoadNeedsExplicitScope({ unbounded: true })).toBe(
      false,
    );
  });
});
