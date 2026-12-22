import { describe, expect, it } from "vitest";

import {
  applyAllBudgetRulesToImportRows,
  applyOneBudgetRuleToImportRows,
  undoBankCsvRuleApplySnapshot,
} from "@/lib/captain/ai/bank-csv-autopilot-shared";
import type { BankCsvTransactionRow } from "@/lib/captain/ai/bank-csv-types-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";

function row(
  partial: Partial<BankCsvTransactionRow> & Pick<BankCsvTransactionRow, "id">,
): BankCsvTransactionRow {
  return {
    date: "2026-03-01",
    description: "REWE Markt",
    amount: 12.5,
    currency: "EUR",
    flow: "expense",
    category: "Miscellaneous",
    flags: [],
    ...partial,
  };
}

function rule(
  partial: Partial<BudgetRuleRow> &
    Pick<BudgetRuleRow, "id" | "payeeContains" | "category">,
): BudgetRuleRow {
  return {
    flow: "expense",
    priority: 10,
    amountMin: null,
    amountMax: null,
    lastAppliedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...partial,
  };
}

describe("bank-csv-autopilot-shared", () => {
  it("applies one rule and builds undo snapshot", () => {
    const rows = [
      row({ id: "a", description: "REWE Markt" }),
      row({ id: "b", description: "Shell", category: "Transport" }),
    ];
    const r = rule({
      id: "rule1",
      payeeContains: "rewe",
      category: "Groceries",
    });
    const result = applyOneBudgetRuleToImportRows(rows, r);
    expect(result.changedIds).toEqual(["a"]);
    expect(result.rows[0]?.category).toBe("Groceries");
    expect(result.rows[1]?.category).toBe("Transport");
    expect(result.snapshot.get("a")).toBe("Miscellaneous");
    expect(result.rememberedToken).toBe("rewe");
  });

  it("applies highest-priority matching rule", () => {
    const rows = [row({ id: "a", description: "REWE Markt" })];
    const rules = [
      rule({
        id: "r1",
        payeeContains: "rewe",
        category: "Groceries",
        priority: 200,
      }),
      rule({
        id: "r2",
        payeeContains: "rewe",
        category: "Other",
        priority: 10,
      }),
    ];
    const result = applyAllBudgetRulesToImportRows(rows, rules);
    expect(result.changedIds).toEqual(["a"]);
    expect(result.rows[0]?.category).toBe("Groceries");
    expect(result.rememberedTokens).toEqual(["rewe"]);
  });

  it("skips protected ids and still marks already-matching payees as remembered", () => {
    const rows = [
      row({ id: "a", description: "REWE Markt" }),
      row({ id: "b", description: "REWE City", category: "Groceries" }),
    ];
    const rules = [
      rule({
        id: "r1",
        payeeContains: "rewe",
        category: "Groceries",
      }),
    ];
    const result = applyAllBudgetRulesToImportRows(rows, rules, {
      skipIds: new Set(["a"]),
    });
    expect(result.changedIds).toEqual([]);
    expect(result.rows[0]?.category).toBe("Miscellaneous");
    expect(result.rememberedTokens).toEqual(["rewe"]);
  });

  it("undoes snapshot categories", () => {
    const rows = [row({ id: "a", category: "Groceries" })];
    const snapshot = new Map([["a", "Miscellaneous"]]);
    const undone = undoBankCsvRuleApplySnapshot(rows, snapshot);
    expect(undone[0]?.category).toBe("Miscellaneous");
  });
});
