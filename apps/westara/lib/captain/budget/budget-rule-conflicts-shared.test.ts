import { describe, expect, it } from "vitest";

import {
  exactDuplicateRuleId,
  findDuplicateBudgetRules,
  findRuleConflicts,
  normalizeRulePattern,
  pickBudgetRuleDuplicateKeeper,
  summarizeBudgetRuleListConflicts,
} from "@/lib/captain/budget/budget-rule-conflicts-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";

function rule(
  partial: Partial<BudgetRuleRow> &
    Pick<BudgetRuleRow, "payeeContains" | "category">,
): BudgetRuleRow {
  return {
    id: partial.id ?? "rule-1",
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

describe("normalizeRulePattern", () => {
  it("normalizes REWE variants and legal forms", () => {
    expect(normalizeRulePattern("REWE")).toBe("rewe");
    expect(normalizeRulePattern("Rewe Markt GmbH")).toBe("rewe markt");
    expect(normalizeRulePattern("  Rewe   Markt  ")).toBe("rewe markt");
    expect(normalizeRulePattern("Café Müller AG")).toBe("cafe mueller");
    expect(normalizeRulePattern("ACME e.K.")).toBe("acme");
    expect(normalizeRulePattern("Shop SARL")).toBe("shop");
    expect(normalizeRulePattern("Firma Ltd.")).toBe("firma");
  });
});

describe("exactDuplicateRuleId", () => {
  const candidate = {
    payeeContains: "REWE GmbH",
    category: "Groceries",
    flow: "expense" as const,
    amountMin: null,
    amountMax: null,
  };

  it("returns the id only when category, amount band, and flow all match", () => {
    const exact = rule({
      id: "exact-9",
      payeeContains: "rewe",
      category: "Groceries",
    });
    expect(exactDuplicateRuleId([exact], candidate)).toBe("exact-9");
    expect(
      exactDuplicateRuleId(
        [rule({ id: "rent", payeeContains: "rewe", category: "Rent" })],
        candidate,
      ),
    ).toBeUndefined();
    expect(
      exactDuplicateRuleId(
        [
          rule({
            id: "band",
            payeeContains: "rewe",
            category: "Groceries",
            amountMax: 20,
          }),
        ],
        candidate,
      ),
    ).toBeUndefined();
    expect(
      exactDuplicateRuleId(
        [
          rule({
            id: "income",
            payeeContains: "rewe",
            category: "Groceries",
            flow: "income",
          }),
        ],
        candidate,
      ),
    ).toBeUndefined();
  });
});

describe("findRuleConflicts", () => {
  it("flags exact twins including Account transfer", () => {
    const existing = [
      rule({
        id: "t1",
        payeeContains: "Sparkasse",
        category: "Account transfer",
        flow: "expense",
      }),
    ];
    const conflicts = findRuleConflicts(existing, {
      payeeContains: "sparkasse gmbh",
      category: "Account transfer",
      flow: "expense",
      amountMin: null,
      amountMax: null,
    });
    expect(conflicts.exact.map((r) => r.id)).toEqual(["t1"]);
    expect(conflicts.sameNeedleOtherCategory).toHaveLength(0);
  });

  it("flags same needle other category", () => {
    const existing = [
      rule({ id: "g", payeeContains: "rewe", category: "Groceries" }),
    ];
    const conflicts = findRuleConflicts(existing, {
      payeeContains: "REWE GmbH",
      category: "Restaurants",
      flow: "expense",
      amountMin: null,
      amountMax: null,
    });
    expect(conflicts.exact).toHaveLength(0);
    expect(conflicts.sameNeedleOtherCategory.map((r) => r.id)).toEqual(["g"]);
  });

  it("flags broader and narrower needles", () => {
    const existing = [
      rule({ id: "broad", payeeContains: "rewe", category: "Groceries" }),
      rule({
        id: "narrow",
        payeeContains: "rewe markt sud",
        category: "Groceries",
      }),
    ];
    const conflicts = findRuleConflicts(existing, {
      payeeContains: "rewe markt",
      category: "Groceries",
      flow: "expense",
      amountMin: null,
      amountMax: null,
    });
    expect(conflicts.broader.map((r) => r.id)).toEqual(["broad"]);
    expect(conflicts.narrower.map((r) => r.id)).toEqual(["narrow"]);
  });

  it("flags cross-flow twins separately", () => {
    const existing = [
      rule({
        id: "in",
        payeeContains: "paypal",
        category: "Other income",
        flow: "income",
      }),
    ];
    const conflicts = findRuleConflicts(existing, {
      payeeContains: "PayPal",
      category: "Fees",
      flow: "expense",
      amountMin: null,
      amountMax: null,
    });
    expect(conflicts.crossFlowTwin.map((r) => r.id)).toEqual(["in"]);
    expect(
      findDuplicateBudgetRules(existing, {
        payeeContains: "PayPal",
        category: "Fees",
        flow: "expense",
        amountMin: null,
        amountMax: null,
      }),
    ).toHaveLength(0);
  });

  it("requires matching amount band for exact", () => {
    const existing = [
      rule({
        id: "any",
        payeeContains: "netflix",
        category: "Subscriptions",
        amountMin: null,
        amountMax: null,
      }),
    ];
    const conflicts = findRuleConflicts(existing, {
      payeeContains: "netflix",
      category: "Subscriptions",
      flow: "expense",
      amountMin: 15,
      amountMax: 15,
    });
    expect(conflicts.exact).toHaveLength(0);
    expect(conflicts.sameNeedleOtherCategory.map((r) => r.id)).toEqual(["any"]);
  });
});

describe("summarizeBudgetRuleListConflicts", () => {
  it("marks exact pill for identical transfer rules, not expense/income pair", () => {
    const transferDupes = [
      rule({
        id: "t1",
        payeeContains: "Hauskonto",
        category: "Account transfer",
        flow: "expense",
        createdAt: "2026-01-01T00:00:00.000Z",
      }),
      rule({
        id: "t2",
        payeeContains: "Hauskonto",
        category: "Account transfer",
        flow: "expense",
        createdAt: "2026-02-01T00:00:00.000Z",
      }),
    ];
    expect(summarizeBudgetRuleListConflicts(transferDupes, "t1")).toEqual({
      exactCount: 1,
      overlapCount: 0,
      hasCrossFlowTwin: false,
    });

    const crossFlow = [
      rule({
        id: "out",
        payeeContains: "PayPal",
        category: "Fees",
        flow: "expense",
      }),
      rule({
        id: "in",
        payeeContains: "PayPal",
        category: "Other income",
        flow: "income",
      }),
    ];
    expect(summarizeBudgetRuleListConflicts(crossFlow, "out")).toEqual({
      exactCount: 0,
      overlapCount: 0,
      hasCrossFlowTwin: true,
    });
    expect(pickBudgetRuleDuplicateKeeper(transferDupes).id).toBe("t1");
  });

  it("prefers most recently applied as keeper", () => {
    const group = [
      rule({
        id: "old",
        payeeContains: "REWE",
        category: "Groceries",
        createdAt: "2026-01-01T00:00:00.000Z",
        lastAppliedAt: "2026-01-10T00:00:00.000Z",
      }),
      rule({
        id: "new",
        payeeContains: "REWE",
        category: "Groceries",
        createdAt: "2026-02-01T00:00:00.000Z",
        lastAppliedAt: "2026-03-01T00:00:00.000Z",
      }),
    ];
    expect(pickBudgetRuleDuplicateKeeper(group).id).toBe("new");
  });
});
