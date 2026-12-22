import { describe, expect, it } from "vitest";

import {
  BUDGET_RECONCILE_KEEP_BOTH_EMPTY_KEYS,
  budgetReconcileKeepBothKey,
  filterBudgetReconcileKeepBothPairs,
  getBudgetReconcileKeepBothClientSnapshot,
  getBudgetReconcileKeepBothServerSnapshot,
  resetBudgetReconcileKeepBothSnapshotForTests,
} from "@/lib/captain/budget/budget-reconcile-keep-both-shared";

describe("budgetReconcileKeepBothKey", () => {
  it("is order-independent", () => {
    expect(budgetReconcileKeepBothKey("b", "a")).toBe(
      budgetReconcileKeepBothKey("a", "b"),
    );
    expect(budgetReconcileKeepBothKey("a", "a")).toBe("");
    expect(budgetReconcileKeepBothKey("", "a")).toBe("");
  });
});

describe("filterBudgetReconcileKeepBothPairs", () => {
  const pairs = [
    { importedId: "i1", manualId: "m1" },
    { importedId: "i2", manualId: "m2" },
  ];

  it("returns the same list when nothing is marked keep-both", () => {
    expect(filterBudgetReconcileKeepBothPairs(pairs, new Set())).toBe(pairs);
  });

  it("drops marked lookalikes regardless of id order", () => {
    const keys = new Set([budgetReconcileKeepBothKey("m1", "i1")]);
    expect(filterBudgetReconcileKeepBothPairs(pairs, keys)).toEqual([
      { importedId: "i2", manualId: "m2" },
    ]);
  });
});

describe("keep-both snapshot stability", () => {
  it("returns a stable reference when keys are unchanged", () => {
    resetBudgetReconcileKeepBothSnapshotForTests();
    const a = getBudgetReconcileKeepBothClientSnapshot();
    const b = getBudgetReconcileKeepBothClientSnapshot();
    expect(a).toBe(b);
  });

  it("server snapshot is the empty singleton", () => {
    expect(getBudgetReconcileKeepBothServerSnapshot()).toBe(
      BUDGET_RECONCILE_KEEP_BOTH_EMPTY_KEYS,
    );
    expect(getBudgetReconcileKeepBothServerSnapshot()).toBe(
      getBudgetReconcileKeepBothServerSnapshot(),
    );
  });
});
