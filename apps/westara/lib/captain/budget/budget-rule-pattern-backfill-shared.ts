/**
 * Plan `budget_rules.normalized_pattern` rewrites from the app normalizer.
 * The script applies this list; this module does not touch a database.
 */

import { normalizeRulePattern } from "@/lib/captain/budget/budget-rule-conflicts-shared";

export type BudgetRulePatternSource = {
  id: string;
  payeeContains: string;
  normalizedPattern: string | null;
};

export type BudgetRulePatternUpdate = {
  id: string;
  from: string | null;
  to: string | null;
};

/** Rows whose stored pattern disagrees with `normalizeRulePattern(payeeContains)`. */
export function budgetRulePatternUpdates(
  rows: readonly BudgetRulePatternSource[],
): BudgetRulePatternUpdate[] {
  const updates: BudgetRulePatternUpdate[] = [];
  for (const row of rows) {
    const to = normalizeRulePattern(row.payeeContains) || null;
    if (to === row.normalizedPattern) continue;
    updates.push({ id: row.id, from: row.normalizedPattern, to });
  }
  return updates;
}
