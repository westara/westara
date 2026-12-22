import { describe, expect, it } from "vitest";
import {
  buildLearnOnEditOffer,
  learnOnEditSessionKey,
} from "@/lib/captain/budget/budget-rules-learn-on-edit-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";

function rule(
  partial: Partial<BudgetRuleRow> &
    Pick<BudgetRuleRow, "payeeContains" | "category">,
): BudgetRuleRow {
  return {
    id: partial.id ?? "r1",
    payeeContains: partial.payeeContains,
    amountMin: partial.amountMin ?? null,
    amountMax: partial.amountMax ?? null,
    category: partial.category,
    flow: partial.flow ?? "expense",
    priority: partial.priority ?? 100,
    lastAppliedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("buildLearnOnEditOffer", () => {
  it("returns null when category unchanged", () => {
    expect(
      buildLearnOnEditOffer({
        priorCategory: "Groceries",
        nextCategory: "Groceries",
        payee: "REWE Markt",
        flow: "expense",
        amount: 20,
      }),
    ).toBeNull();
  });

  it("offers a needle when category changes", () => {
    const offer = buildLearnOnEditOffer({
      priorCategory: "Miscellaneous",
      nextCategory: "Groceries",
      payee: "REWE Markt München GmbH",
      flow: "expense",
      amount: 42,
    });
    expect(offer?.payeeContains).toBe("rewe");
    expect(offer?.category).toBe("Groceries");
  });

  it("offers the Abo id when Empfänger hid the remittance", () => {
    const offer = buildLearnOnEditOffer({
      priorCategory: "Fees",
      nextCategory: "Subscriptions",
      payee:
        "Stadtwerke Verkehrsgesellschaft mbH\nAbo 123456-2-082026-1 V-123456-2",
      flow: "expense",
      amount: 49,
    });
    expect(offer?.payeeContains).toBe("abo 123456");
  });

  it("does not learn Amazon → one category from a split parent", () => {
    expect(
      buildLearnOnEditOffer({
        priorCategory: "Other",
        nextCategory: "Groceries",
        payee: "Amazon EU",
        flow: "expense",
        amount: 87.43,
        splitRole: "identity",
      }),
    ).toBeNull();
  });

  it("skips when an existing rule already maps correctly", () => {
    const offer = buildLearnOnEditOffer({
      priorCategory: "Miscellaneous",
      nextCategory: "Groceries",
      payee: "REWE Süd",
      flow: "expense",
      amount: 10,
      existingRules: [rule({ payeeContains: "rewe", category: "Groceries" })],
    });
    expect(offer).toBeNull();
  });

  it("builds stable session keys", () => {
    expect(learnOnEditSessionKey("REWE", "Groceries")).toBe(
      learnOnEditSessionKey("rewe", "groceries"),
    );
  });
});
