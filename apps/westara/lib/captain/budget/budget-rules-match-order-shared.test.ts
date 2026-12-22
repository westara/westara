import { describe, expect, it } from "vitest";

import {
  budgetRulesAssistantOwnerId,
  countMatchOrderChanges,
  dismissMatchOrderPreview,
  type MatchOrderBooking,
  matchOrderPreviewDismissed,
} from "@/lib/captain/budget/budget-rules-match-order-shared";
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
    flow: partial.flow ?? "expense",
    priority: partial.priority ?? 100,
    lastAppliedAt: null,
    createdAt: partial.createdAt ?? "2026-01-01T00:00:00.000Z",
    source: partial.source ?? "user",
  };
}

function booking(
  partial: Partial<MatchOrderBooking> &
    Pick<MatchOrderBooking, "payee" | "category">,
): MatchOrderBooking {
  return {
    payee: partial.payee,
    bankPayee: partial.bankPayee,
    amount: partial.amount ?? 10,
    flow: partial.flow ?? "expense",
    category: partial.category,
    splitRole: partial.splitRole,
  };
}

const reweRules = [
  rule({
    id: "broad",
    payeeContains: "rewe",
    category: "Groceries",
    createdAt: "2026-08-01T00:00:00.000Z",
  }),
  rule({
    id: "togo",
    payeeContains: "rewe to go",
    category: "Restaurants",
    createdAt: "2026-01-01T00:00:00.000Z",
  }),
];

describe("countMatchOrderChanges", () => {
  it("counts a stored old winner that the new order would rewrite", () => {
    const count = countMatchOrderChanges(reweRules, [
      booking({ payee: "REWE TO GO Berlin", category: "Groceries" }),
    ]);
    expect(count).toBe(1);
  });

  it("counts a row only when the new winner differs from both stored and the old winner", () => {
    const differsFromBoth = countMatchOrderChanges(reweRules, [
      booking({
        payee: "REWE TO GO Berlin",
        category: "Fees",
      }),
    ]);
    expect(differsFromBoth).toBe(1);

    const sameWinner = countMatchOrderChanges(
      [
        rule({
          id: "only",
          payeeContains: "rewe",
          category: "Groceries",
        }),
      ],
      [booking({ payee: "REWE Markt", category: "Fees" })],
    );
    expect(sameWinner).toBe(0);
  });

  it("skips an identity row", () => {
    const count = countMatchOrderChanges(reweRules, [
      booking({
        payee: "REWE TO GO Berlin",
        category: "Groceries",
        splitRole: "identity",
      }),
    ]);
    expect(count).toBe(0);
  });
});

describe("match order preview dismissal", () => {
  it("stores the flag for that owner only", () => {
    const saved = new Map<string, string>();
    const storage = {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => {
        saved.set(key, value);
      },
    };
    expect(matchOrderPreviewDismissed(storage, "owner-a")).toBe(false);
    dismissMatchOrderPreview(storage, "owner-a");
    expect(matchOrderPreviewDismissed(storage, "owner-a")).toBe(true);
    expect(matchOrderPreviewDismissed(storage, "owner-b")).toBe(false);
  });
});

describe("budgetRulesAssistantOwnerId", () => {
  it("uses the actor on All and the named person otherwise", () => {
    expect(budgetRulesAssistantOwnerId("actor", { kind: "all" })).toBe("actor");
    expect(budgetRulesAssistantOwnerId("actor", { kind: "me" })).toBe("actor");
    expect(
      budgetRulesAssistantOwnerId("actor", {
        kind: "person",
        userId: "member",
      }),
    ).toBe("member");
  });
});
