import { describe, expect, it } from "vitest";

import {
  budgetRuleOrderAbove,
  isBudgetRuleMatchSorted,
  splitBudgetRuleMatches,
} from "@/lib/captain/budget/budget-rule-detail-shared";
import {
  type BudgetRuleRow,
  type BudgetRuleTestTransaction,
  findMatchingBudgetRule,
} from "@/lib/captain/budget/budget-rules-shared";

function rule(
  partial: Partial<BudgetRuleRow> & Pick<BudgetRuleRow, "id" | "payeeContains">,
): BudgetRuleRow {
  return {
    amountMin: null,
    amountMax: null,
    category: "Groceries",
    flow: "expense",
    priority: 100,
    lastAppliedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...partial,
  };
}

function match(
  partial: Partial<BudgetRuleTestTransaction> &
    Pick<BudgetRuleTestTransaction, "id" | "payee">,
): BudgetRuleTestTransaction {
  return {
    date: "2026-12-01",
    amount: 20,
    flow: "expense",
    category: "Groceries",
    ...partial,
  };
}

const broad = rule({ id: "broad", payeeContains: "rewe" });
const narrow = rule({
  id: "narrow",
  payeeContains: "rewe to go",
  category: "Restaurants",
});

describe("splitBudgetRuleMatches", () => {
  it("splits by what sorting does: sorted, not applied, taken", () => {
    const split = splitBudgetRuleMatches(
      broad,
      [broad, narrow],
      [
        match({ id: "sorted", payee: "REWE Markt" }),
        match({ id: "open", payee: "REWE Markt", category: "Restaurants" }),
        match({ id: "t1", payee: "REWE to go", category: "Restaurants" }),
        match({ id: "t2", payee: "REWE to go" }),
      ],
    );
    expect(split.sorted.map((m) => m.id)).toEqual(["sorted"]);
    expect(split.notApplied.map((m) => m.id)).toEqual(["open"]);
    expect(split.taken).toHaveLength(1);
    expect(split.taken[0]?.rule.id).toBe("narrow");
    expect(split.taken[0]?.matches.map((m) => m.id)).toEqual(["t1", "t2"]);
  });

  it("keeps a match no rule claims as this rule's own", () => {
    const edited = rule({ id: "edited", payeeContains: "lidl" });
    const split = splitBudgetRuleMatches(
      edited,
      [rule({ id: "edited", payeeContains: "aldi" })],
      [match({ id: "m", payee: "LIDL Filiale", category: "Restaurants" })],
    );
    expect(split.notApplied.map((m) => m.id)).toEqual(["m"]);
    expect(split.taken).toEqual([]);
  });

  it("treats a pending title rename as not applied", () => {
    const renaming = { ...broad, displayPayee: "REWE" };
    expect(
      isBudgetRuleMatchSorted(
        renaming,
        match({ id: "x", payee: "REWE Markt" }),
      ),
    ).toBe(false);
    expect(
      isBudgetRuleMatchSorted(broad, match({ id: "y", payee: "REWE Markt" })),
    ).toBe(true);
  });
});

describe("budgetRuleOrderAbove", () => {
  it("moves the rule directly above the one that wins its bookings", () => {
    const rules = [broad, narrow];
    const order = budgetRuleOrderAbove(rules, "broad", "narrow");
    expect(order).toEqual(["broad", "narrow"]);
  });

  it("makes the moved rule win once the priorities follow the order", () => {
    const rules = [broad, narrow];
    const order = budgetRuleOrderAbove(rules, "broad", "narrow") ?? [];
    const reprioritized = rules.map((r) => ({
      ...r,
      priority: 1000 - order.indexOf(r.id) * 10,
    }));
    expect(
      findMatchingBudgetRule(reprioritized, {
        payee: "REWE to go",
        amount: 5,
        flow: "expense",
      })?.id,
    ).toBe("broad");
  });

  it("returns null when it already ranks higher or a rule is missing", () => {
    expect(budgetRuleOrderAbove([broad, narrow], "narrow", "broad")).toBeNull();
    expect(budgetRuleOrderAbove([broad], "broad", "gone")).toBeNull();
  });
});
