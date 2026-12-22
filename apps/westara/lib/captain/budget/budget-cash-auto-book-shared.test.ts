import { describe, expect, it } from "vitest";

import { planCashAutoBookParts } from "@/lib/captain/budget/budget-cash-auto-book-shared";

describe("planCashAutoBookParts", () => {
  it("unsplit withdrawal: the whole amount becomes cash_spent", () => {
    expect(planCashAutoBookParts(120, [])).toEqual([
      { amount: 120, category: "cash_spent", notes: null },
    ]);
  });

  it("partly split: keeps own legs, the open rest becomes cash_spent", () => {
    expect(
      planCashAutoBookParts(45, [
        { amount: 75, category: "Groceries", notes: "Markt" },
        { amount: 45, category: "Account transfer", notes: null },
      ]),
    ).toEqual([
      { amount: 75, category: "Groceries", notes: "Markt" },
      { amount: 45, category: "cash_spent", notes: null },
    ]);
  });

  it("nothing open: no booking", () => {
    expect(planCashAutoBookParts(0, [])).toBeNull();
  });
});
