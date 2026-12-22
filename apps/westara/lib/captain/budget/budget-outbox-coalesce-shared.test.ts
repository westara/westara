import { describe, expect, it } from "vitest";

import {
  isPermanentBudgetTransactionStatus,
  mergeCreateInputWithPatch,
  mergePatchInputs,
} from "@/lib/captain/budget/budget-outbox-coalesce-shared";
import type { BudgetTransactionCreateInput } from "@/lib/captain/budget/budget-transactions-shared";

const baseCreate: BudgetTransactionCreateInput = {
  date: "2026-07-01",
  payee: "REWE",
  amount: 40,
  flow: "expense",
  category: "Groceries",
  accountId: "acct-1",
};

describe("mergeCreateInputWithPatch", () => {
  it("applies amount and category edits onto a pending create", () => {
    expect(
      mergeCreateInputWithPatch(baseCreate, {
        amount: 55.5,
        category: "Restaurants",
      }),
    ).toEqual({
      ...baseCreate,
      amount: 55.5,
      category: "Restaurants",
    });
  });

  it("allows clearing optional notes", () => {
    expect(
      mergeCreateInputWithPatch(
        { ...baseCreate, notes: "old" },
        { notes: null },
      ).notes,
    ).toBeNull();
  });
});

describe("mergePatchInputs", () => {
  it("lets later fields win", () => {
    expect(
      mergePatchInputs(
        { amount: 10, payee: "A" },
        { amount: 20, category: "Rent" },
      ),
    ).toEqual({ amount: 20, payee: "A", category: "Rent" });
  });
});

describe("isPermanentBudgetTransactionStatus", () => {
  it("flags validation and not-found codes", () => {
    expect(isPermanentBudgetTransactionStatus(400)).toBe(true);
    expect(isPermanentBudgetTransactionStatus(404)).toBe(true);
    expect(isPermanentBudgetTransactionStatus(409)).toBe(true);
    expect(isPermanentBudgetTransactionStatus(503)).toBe(false);
  });
});
