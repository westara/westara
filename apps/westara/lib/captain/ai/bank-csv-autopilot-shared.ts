/**
 * Pure autopilot apply for bank import review rows.
 * Keeps rule-matching side effects out of the React supercharger.
 */

import type { BankCsvTransactionRow } from "@/lib/captain/ai/bank-csv-types-shared";
import {
  type BudgetRuleRow,
  findMatchingBudgetRule,
  ruleMatchesTransaction,
} from "@/lib/captain/budget/budget-rules-shared";

export type BankCsvAutopilotApplyResult = {
  rows: BankCsvTransactionRow[];
  changedIds: string[];
  /** Previous category by row id — for undo. */
  snapshot: Map<string, string>;
  /** Payee token from a single applied rule (Merken flow). */
  rememberedToken: string | null;
  /** Distinct payee tokens that already have a matching rule. */
  rememberedTokens: string[];
};

/** Apply one rule to matching import rows (category only). */
export function applyOneBudgetRuleToImportRows(
  rows: readonly BankCsvTransactionRow[],
  rule: BudgetRuleRow,
): BankCsvAutopilotApplyResult {
  const changedIds: string[] = [];
  const snapshot = new Map<string, string>();

  const next = rows.map((r) => {
    if (
      ruleMatchesTransaction(rule, {
        payee: r.description,
        amount: r.amount,
        flow: r.flow,
      })
    ) {
      if (r.category !== rule.category) {
        snapshot.set(r.id, r.category);
        changedIds.push(r.id);
      }
      return { ...r, category: rule.category };
    }
    return r;
  });

  const token = rule.payeeContains?.toLowerCase()?.trim() || null;
  return {
    rows: next,
    changedIds,
    snapshot,
    rememberedToken: token,
    rememberedTokens: token ? [token] : [],
  };
}

/** Apply first matching rule (priority order) to each import row. */
export function applyAllBudgetRulesToImportRows(
  rows: readonly BankCsvTransactionRow[],
  rules: readonly BudgetRuleRow[],
  options?: { skipIds?: ReadonlySet<string> },
): BankCsvAutopilotApplyResult {
  const changedIds: string[] = [];
  const snapshot = new Map<string, string>();
  const remembered = new Set<string>();
  const skipIds = options?.skipIds;

  const next = rows.map((row) => {
    if (skipIds?.has(row.id)) return row;
    const match = findMatchingBudgetRule([...rules], {
      payee: row.description,
      amount: row.amount,
      flow: row.flow,
    });
    if (!match) return row;
    const token = match.payeeContains?.toLowerCase()?.trim();
    if (token) remembered.add(token);
    if (match.category !== row.category) {
      snapshot.set(row.id, row.category);
      changedIds.push(row.id);
      return { ...row, category: match.category };
    }
    return row;
  });

  return {
    rows: next,
    changedIds,
    snapshot,
    rememberedToken: null,
    rememberedTokens: [...remembered],
  };
}

/** Undo categories from a prior apply snapshot. */
export function undoBankCsvRuleApplySnapshot(
  rows: readonly BankCsvTransactionRow[],
  snapshot: ReadonlyMap<string, string>,
): BankCsvTransactionRow[] {
  return rows.map((r) => {
    if (!snapshot.has(r.id)) return r;
    const prevCat = snapshot.get(r.id);
    return { ...r, category: prevCat ?? r.category };
  });
}
