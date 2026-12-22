import { describe, expect, it } from "vitest";

import {
  type BudgetRuleFormValues,
  budgetRuleFormSaveKey,
  budgetRuleFormScratchDefaults,
  buildBudgetRuleFormDefaults,
} from "@/lib/captain/budget/budget-rule-form-defaults-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";

const edited: BudgetRuleRow = {
  id: "rule-a",
  payeeContains: "bank",
  amountMin: null,
  amountMax: null,
  category: "Transfer",
  flow: "expense",
  priority: 10,
  lastAppliedAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  displayPayee: "Hausbank",
};

describe("budgetRuleFormScratchDefaults", () => {
  it("starts with an empty Empfänger and no pattern chips", () => {
    expect(budgetRuleFormScratchDefaults()).toMatchObject({
      payeeContains: "",
      displayPayee: "",
      suggestions: [],
      amountMode: "any",
      amountMin: null,
      amountMax: null,
      exactAmount: null,
      flow: "expense",
    });
  });
});

describe("buildBudgetRuleFormDefaults", () => {
  it("keeps Rules-page Add empty even when a last edit or booking text leaks in", () => {
    const defaults = buildBudgetRuleFormDefaults({
      mode: "create",
      scratch: true,
      rule: edited,
      initialPayee: "bank",
      sourcePayee: "bank transfer Musterbank",
      initialAmount: 40,
    });
    expect(defaults.payeeContains).toBe("");
    expect(defaults.suggestions).toEqual([]);
    expect(defaults.displayPayee).toBe("");
  });

  it("treats create without a booking source as scratch", () => {
    const defaults = buildBudgetRuleFormDefaults({
      mode: "create",
      initialAmountMode: "any",
    });
    expect(defaults.payeeContains).toBe("");
    expect(defaults.suggestions).toEqual([]);
  });

  it("prefills Merken from a booking and offers pattern chips", () => {
    const defaults = buildBudgetRuleFormDefaults({
      mode: "create",
      initialPayee: "bank",
      sourcePayee: "bank transfer",
      initialCategory: "Transfer",
    });
    expect(defaults.payeeContains).toBe("bank");
    expect(defaults.suggestions.length).toBeGreaterThan(1);
    expect(defaults.suggestions).toContain("bank");
    expect(defaults.suggestions).toContain("bank transfer");
  });

  it("loads an existing rule when editing", () => {
    const defaults = buildBudgetRuleFormDefaults({
      mode: "edit",
      rule: edited,
    });
    expect(defaults.payeeContains).toBe("bank");
    expect(defaults.category).toBe("Transfer");
    expect(defaults.displayPayee).toBe("Hausbank");
  });
});

describe("budgetRuleFormSaveKey", () => {
  const opened: BudgetRuleFormValues = {
    payeeContains: "rewe",
    flow: "expense",
    category: "Groceries",
    displayPayee: "",
    linkedContractId: null,
    amountMode: "any",
    amountMin: "",
    amountMax: "",
    exactAmount: "",
  };
  const key = budgetRuleFormSaveKey(opened);
  const changed = (patch: Partial<BudgetRuleFormValues>) =>
    budgetRuleFormSaveKey({ ...opened, ...patch }) !== key;

  it("is unchanged when the form saves the same rule", () => {
    expect(changed({})).toBe(false);
    expect(changed({ payeeContains: "  REWE " })).toBe(false);
    expect(changed({ displayPayee: "   " })).toBe(false);
    // Typed in the range fields but left on "any amount": nothing is saved.
    expect(changed({ amountMin: "5" })).toBe(false);
    // Only debt repayment keeps a contract id.
    expect(changed({ linkedContractId: "contract-1" })).toBe(false);
  });

  it("is changed by every saved field", () => {
    expect(changed({ payeeContains: "rewe markt" })).toBe(true);
    expect(changed({ flow: "income" })).toBe(true);
    expect(changed({ category: "Dining" })).toBe(true);
    expect(changed({ displayPayee: "REWE" })).toBe(true);
    expect(changed({ amountMode: "exact", exactAmount: "12" })).toBe(true);
    expect(changed({ amountMode: "range", amountMax: "60" })).toBe(true);
  });

  it("compares amounts by value, not by how they were typed", () => {
    const exact = budgetRuleFormSaveKey({
      ...opened,
      amountMode: "exact",
      exactAmount: "12",
    });
    expect(
      budgetRuleFormSaveKey({
        ...opened,
        amountMode: "exact",
        exactAmount: "12,00",
      }),
    ).toBe(exact);
    expect(
      budgetRuleFormSaveKey({
        ...opened,
        amountMode: "range",
        amountMin: "12",
        amountMax: "12,00",
      }),
    ).toBe(exact);
  });

  it("treats an amount it cannot read as a change, so submit can explain it", () => {
    const blank = budgetRuleFormSaveKey({ ...opened, amountMode: "exact" });
    expect(
      budgetRuleFormSaveKey({
        ...opened,
        amountMode: "exact",
        exactAmount: "abc",
      }),
    ).not.toBe(blank);
  });
});
