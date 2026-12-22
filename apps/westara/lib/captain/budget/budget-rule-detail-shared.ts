/**
 * Client-safe helpers for the Rules list detail panel: split a rule's
 * matching bookings by what sorting really does with them, and build the
 * order for "Prioritize {rule}".
 */

import {
  applyBudgetRuleDisplayPayee,
  type BudgetRuleRow,
  type BudgetRuleTestTransaction,
  findMatchingBudgetRule,
  sortBudgetRulesByPriority,
} from "@/lib/captain/budget/budget-rules-shared";

export type BudgetRuleTakenGroup = {
  /** The rule that wins these bookings. */
  rule: BudgetRuleRow;
  matches: BudgetRuleTestTransaction[];
};

export type BudgetRuleMatchSplit = {
  /** This rule wins them, but they are not in its category (or title) yet. */
  notApplied: BudgetRuleTestTransaction[];
  /** This rule wins them and they already look the way it says. */
  sorted: BudgetRuleTestTransaction[];
  /** A higher-ranked rule wins them, grouped by that rule, most first. */
  taken: BudgetRuleTakenGroup[];
};

/** Already sorted: rule's category and flow, and its display title if any. */
export function isBudgetRuleMatchSorted(
  rule: Pick<BudgetRuleRow, "category" | "flow" | "displayPayee">,
  match: BudgetRuleTestTransaction,
): boolean {
  if (match.category !== rule.category || match.flow !== rule.flow) {
    return false;
  }
  const renamed = applyBudgetRuleDisplayPayee(
    match.payee,
    match.bankPayee,
    rule.displayPayee,
  );
  return renamed.payee === match.payee;
}

/**
 * Split matches of `rule` with the live matcher over all `rules`. A match no
 * rule claims (the rule was just edited and the list is stale) counts as this
 * rule's own.
 */
export function splitBudgetRuleMatches(
  rule: BudgetRuleRow,
  rules: BudgetRuleRow[],
  matches: readonly BudgetRuleTestTransaction[],
): BudgetRuleMatchSplit {
  const notApplied: BudgetRuleTestTransaction[] = [];
  const sorted: BudgetRuleTestTransaction[] = [];
  const takenById = new Map<string, BudgetRuleTakenGroup>();
  for (const match of matches) {
    const winner = findMatchingBudgetRule(rules, {
      payee: match.payee,
      amount: match.amount,
      flow: match.flow,
      bankPayee: match.bankPayee,
    });
    if (winner && winner.id !== rule.id) {
      const group = takenById.get(winner.id) ?? { rule: winner, matches: [] };
      group.matches.push(match);
      takenById.set(winner.id, group);
      continue;
    }
    if (isBudgetRuleMatchSorted(rule, match)) sorted.push(match);
    else notApplied.push(match);
  }
  const taken = [...takenById.values()].sort(
    (a, b) => b.matches.length - a.matches.length,
  );
  return { notApplied, sorted, taken };
}

/**
 * Full priority order with `ruleId` moved directly above `aboveId`, for the
 * reorder endpoint. Null when either rule is missing or it already ranks
 * higher.
 */
export function budgetRuleOrderAbove(
  rules: BudgetRuleRow[],
  ruleId: string,
  aboveId: string,
): string[] | null {
  const ordered = sortBudgetRulesByPriority(rules).map((rule) => rule.id);
  const from = ordered.indexOf(ruleId);
  const target = ordered.indexOf(aboveId);
  if (from < 0 || target < 0 || from < target) return null;
  const without = ordered.filter((id) => id !== ruleId);
  without.splice(without.indexOf(aboveId), 0, ruleId);
  return without;
}
