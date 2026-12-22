import { describe, expect, it } from "vitest";

import {
  filterApplyPlanByTransactionIds,
  mergeMatchSelection,
  planBudgetRulesApply,
  planItemToApplyChange,
  seedBudgetRulesApplySelection,
  setAllIds,
  summarizeApplyPlanByRule,
  toggleIdInSet,
} from "@/lib/captain/budget/budget-rules-apply-plan-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";

function rule(
  partial: Partial<BudgetRuleRow> &
    Pick<BudgetRuleRow, "id" | "payeeContains" | "category">,
): BudgetRuleRow {
  return {
    id: partial.id,
    payeeContains: partial.payeeContains,
    amountMin: partial.amountMin ?? null,
    amountMax: partial.amountMax ?? null,
    category: partial.category,
    displayPayee: partial.displayPayee ?? null,
    flow: partial.flow ?? "expense",
    priority: partial.priority ?? 100,
    lastAppliedAt: partial.lastAppliedAt ?? null,
    createdAt: partial.createdAt ?? "2026-01-01T00:00:00.000Z",
  };
}

const rules: BudgetRuleRow[] = [
  rule({ id: "low", payeeContains: "rewe", category: "Other", priority: 50 }),
  rule({
    id: "high",
    payeeContains: "rewe",
    category: "Groceries",
    priority: 200,
  }),
  rule({
    id: "netflix",
    payeeContains: "netflix",
    category: "Entertainment & Sport",
    priority: 100,
  }),
];

const txs = [
  {
    id: "t1",
    date: "2026-07-01",
    payee: "REWE Süd",
    amount: 42,
    flow: "expense" as const,
    category: "Uncategorized",
  },
  {
    id: "t2",
    date: "2026-06-15",
    payee: "Netflix.com",
    amount: 15.99,
    flow: "expense" as const,
    category: "Entertainment & Sport",
  },
  {
    id: "t3",
    date: "2026-07-10",
    payee: "REWE City",
    amount: 20,
    flow: "expense" as const,
    category: "Groceries",
  },
];

describe("planBudgetRulesApply", () => {
  it("picks highest priority rule and skips already correct", () => {
    const plan = planBudgetRulesApply(rules, txs);
    expect(plan.total).toBe(1);
    expect(plan.items[0]?.transactionId).toBe("t1");
    expect(plan.items[0]?.ruleId).toBe("high");
  });

  it("lets the older longer needle win over a newer short one", () => {
    const plan = planBudgetRulesApply(
      [
        rule({
          id: "broad",
          payeeContains: "rewe",
          category: "Groceries",
          createdAt: "2026-08-01T00:00:00.000Z",
        }),
        rule({
          id: "specific",
          payeeContains: "rewe to go",
          category: "Restaurants",
          createdAt: "2026-01-01T00:00:00.000Z",
        }),
      ],
      [
        {
          id: "togo",
          date: "2026-08-03",
          payee: "REWE TO GO Berlin",
          amount: 9,
          flow: "expense",
          category: "Groceries",
        },
      ],
    );
    expect(plan.total).toBe(1);
    expect(plan.items[0]?.ruleId).toBe("specific");
    expect(plan.items[0]?.toCategory).toBe("Restaurants");
  });

  it("does not smash a split identity leftover category", () => {
    const plan = planBudgetRulesApply(rules, [
      {
        id: "split-parent",
        date: "2026-07-01",
        payee: "REWE",
        amount: 20,
        flow: "expense",
        category: "Other",
        splitRole: "identity",
      },
    ]);
    expect(plan.total).toBe(0);
  });

  it("respects ruleIds subset", () => {
    const plan = planBudgetRulesApply(rules, txs, { ruleIds: ["netflix"] });
    expect(plan.total).toBe(0);
  });

  it("includes a display-payee mismatch when category already matches", () => {
    const named = [
      rule({
        id: "high",
        payeeContains: "rewe",
        category: "Groceries",
        priority: 200,
        displayPayee: "Rewe",
      }),
    ];
    const plan = planBudgetRulesApply(named, [
      {
        id: "t3",
        date: "2026-07-10",
        payee: "REWE City",
        amount: 20,
        flow: "expense",
        category: "Groceries",
      },
    ]);
    expect(plan.total).toBe(1);
    expect(plan.items[0]?.toPayee).toBe("Rewe");
    expect(plan.items[0]?.fromPayee).toBe("REWE City");
  });

  it("includes already-matching when onlyMismatches is false", () => {
    const plan = planBudgetRulesApply(rules, txs, {
      onlyMismatches: false,
      ruleIds: ["netflix"],
    });
    expect(plan.total).toBe(1);
  });

  it("limits returned items but keeps total", () => {
    const many = Array.from({ length: 5 }, (_, i) => ({
      id: `x${i}`,
      date: `2026-07-0${i + 1}`,
      payee: "REWE",
      amount: 10 + i,
      flow: "expense" as const,
      category: "Other",
    }));
    const plan = planBudgetRulesApply(rules, many, { limit: 2 });
    expect(plan.items).toHaveLength(2);
    expect(plan.total).toBe(5);
  });
});

describe("selection helpers", () => {
  it("mergeMatchSelection defaults all on", () => {
    expect([...mergeMatchSelection(["a", "b"], null, null)].sort()).toEqual([
      "a",
      "b",
    ]);
  });

  it("keeps checks and defaults new ids on", () => {
    const prev = new Set(["a"]);
    const next = mergeMatchSelection(["a", "b", "c"], prev, ["a", "b"]);
    expect(next.has("a")).toBe(true);
    expect(next.has("b")).toBe(false);
    expect(next.has("c")).toBe(true);
  });

  it("toggle and setAll", () => {
    expect([...toggleIdInSet(new Set(["a"]), "b", true)].sort()).toEqual([
      "a",
      "b",
    ]);
    expect(setAllIds(["a", "b"], false).size).toBe(0);
  });
});

describe("filterApplyPlanByTransactionIds", () => {
  it("filters plan items", () => {
    const plan = planBudgetRulesApply(rules, txs, { onlyMismatches: false });
    const filtered = filterApplyPlanByTransactionIds(plan.items, ["t2"]);
    expect(filtered).toHaveLength(1);
  });
});

describe("summarizeApplyPlanByRule", () => {
  it("groups counts", () => {
    const plan = planBudgetRulesApply(rules, txs, { onlyMismatches: false });
    expect(summarizeApplyPlanByRule(plan.items).length).toBeGreaterThan(0);
  });
});

describe("seedBudgetRulesApplySelection", () => {
  it("selects all when initial is null", () => {
    expect([...seedBudgetRulesApplySelection(["a", "b"], null)].sort()).toEqual(
      ["a", "b"],
    );
  });

  it("keeps empty selection when initial is empty array", () => {
    expect(seedBudgetRulesApplySelection(["a", "b"], []).size).toBe(0);
  });

  it("intersects with existing ids", () => {
    expect(
      [...seedBudgetRulesApplySelection(["a", "b"], ["b", "c"])].sort(),
    ).toEqual(["b"]);
  });
});

describe("planItemToApplyChange", () => {
  it("maps transaction flow as fromFlow", () => {
    const change = planItemToApplyChange({
      transactionId: "t1",
      date: "2026-07-01",
      payee: "REWE",
      amount: 10,
      flow: "expense",
      fromCategory: "Other",
      toCategory: "Groceries",
      toFlow: "expense",
      fromPayee: "REWE",
      toPayee: "REWE",
      fromBankPayee: null,
      toBankPayee: null,
      ruleId: "r1",
      rulePayeeContains: "rewe",
    });
    expect(change).toEqual({
      transactionId: "t1",
      fromCategory: "Other",
      fromFlow: "expense",
      toCategory: "Groceries",
      toFlow: "expense",
    });
  });
});
