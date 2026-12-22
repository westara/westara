/** Client-safe plan builders for applying Autopilot rules to past transactions. */

import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import {
  applyBudgetRuleDisplayPayee,
  type BudgetRuleRow,
  findMatchingBudgetRule,
  sortBudgetRulesByPriority,
} from "@/lib/captain/budget/budget-rules-shared";
import {
  type BudgetSplitRole,
  budgetSplitCategorizeIsNoOp,
} from "@/lib/captain/budget/budget-split-shared";

export type BudgetRuleApplyPlanItem = {
  transactionId: string;
  date: string;
  payee: string;
  amount: number;
  flow: BudgetFlow;
  fromCategory: string;
  toCategory: string;
  toFlow: BudgetFlow;
  fromPayee: string;
  toPayee: string;
  fromBankPayee: string | null;
  toBankPayee: string | null;
  ruleId: string;
  rulePayeeContains: string;
};

/** Snapshot of a mutation for undo/redo after apply. */
export type BudgetRuleApplyChange = {
  transactionId: string;
  fromCategory: string;
  fromFlow: BudgetFlow;
  toCategory: string;
  toFlow: BudgetFlow;
  fromPayee?: string;
  toPayee?: string;
  /** Logbook deposit created with this apply. Undo deletes it; redo inserts it again. */
  cashDeposit?: {
    logbookTransactionId: string;
    accountId: string;
    amount: number;
    date: string;
    name: string;
  };
};

export function planItemToApplyChange(
  item: BudgetRuleApplyPlanItem,
): BudgetRuleApplyChange {
  return {
    transactionId: item.transactionId,
    fromCategory: item.fromCategory,
    fromFlow: item.flow,
    toCategory: item.toCategory,
    toFlow: item.toFlow,
    ...(item.fromPayee !== item.toPayee
      ? { fromPayee: item.fromPayee, toPayee: item.toPayee }
      : {}),
  };
}

/**
 * When initialRuleIds is null/undefined → select all.
 * When provided (including empty) → only those ids that still exist.
 * Empty array must not fall back to “all” (filtered list with zero matches).
 */
export function seedBudgetRulesApplySelection(
  allRuleIds: readonly string[],
  initialRuleIds?: readonly string[] | null,
): Set<string> {
  if (initialRuleIds == null) {
    return new Set(allRuleIds);
  }
  const allow = new Set(allRuleIds);
  return new Set(initialRuleIds.filter((id) => allow.has(id)));
}

export type BudgetRuleApplyPlanInputTx = {
  id: string;
  date: string;
  payee: string;
  amount: number;
  flow: BudgetFlow;
  category: string;
  bankPayee?: string | null;
  splitRole?: BudgetSplitRole | null;
};

export type PlanBudgetRulesApplyOptions = {
  ruleIds?: readonly string[];
  onlyMismatches?: boolean;
  limit?: number;
};

export type BudgetRulesApplyPlanResult = {
  items: BudgetRuleApplyPlanItem[];
  total: number;
  byRule: Map<string, number>;
};

export function planBudgetRulesApply(
  rules: BudgetRuleRow[],
  transactions: readonly BudgetRuleApplyPlanInputTx[],
  options: PlanBudgetRulesApplyOptions = {},
): BudgetRulesApplyPlanResult {
  const onlyMismatches = options.onlyMismatches !== false;
  const selected =
    options.ruleIds != null && options.ruleIds.length > 0
      ? rules.filter((rule) => options.ruleIds?.includes(rule.id))
      : rules;
  const ordered = sortBudgetRulesByPriority(selected);
  const byRule = new Map<string, number>();
  const all: BudgetRuleApplyPlanItem[] = [];

  for (const tx of transactions) {
    if (budgetSplitCategorizeIsNoOp(tx)) continue;
    const match = findMatchingBudgetRule(ordered, {
      payee: tx.payee,
      amount: tx.amount,
      flow: tx.flow,
      bankPayee: tx.bankPayee,
    });
    if (!match) continue;
    const renamed = applyBudgetRuleDisplayPayee(
      tx.payee,
      tx.bankPayee,
      match.displayPayee,
    );
    const payeeChanges = renamed.payee !== tx.payee;
    if (
      onlyMismatches &&
      tx.category === match.category &&
      tx.flow === match.flow &&
      !payeeChanges
    ) {
      continue;
    }
    all.push({
      transactionId: tx.id,
      date: tx.date,
      payee: tx.payee,
      amount: tx.amount,
      flow: tx.flow,
      fromCategory: tx.category,
      toCategory: match.category,
      toFlow: match.flow,
      fromPayee: tx.payee,
      toPayee: renamed.payee,
      fromBankPayee: tx.bankPayee?.trim() ? tx.bankPayee : null,
      toBankPayee: renamed.bankPayee,
      ruleId: match.id,
      rulePayeeContains: match.payeeContains,
    });
    byRule.set(match.id, (byRule.get(match.id) ?? 0) + 1);
  }

  all.sort((a, b) => b.date.localeCompare(a.date));
  const limit = options.limit;
  const items = limit != null && limit > 0 ? all.slice(0, limit) : all;
  return { items, total: all.length, byRule };
}

export function filterApplyPlanByTransactionIds(
  items: readonly BudgetRuleApplyPlanItem[],
  transactionIds: readonly string[],
): BudgetRuleApplyPlanItem[] {
  if (transactionIds.length === 0) return [];
  const allow = new Set(transactionIds);
  return items.filter((item) => allow.has(item.transactionId));
}

export function mergeMatchSelection(
  matchIds: readonly string[],
  previousChecked: ReadonlySet<string> | null,
  previousMatchIds: readonly string[] | null,
): Set<string> {
  if (previousChecked == null || previousMatchIds == null) {
    return new Set(matchIds);
  }
  const prevUniverse = new Set(previousMatchIds);
  const next = new Set<string>();
  for (const id of matchIds) {
    if (!prevUniverse.has(id) || previousChecked.has(id)) {
      next.add(id);
    }
  }
  return next;
}

export function toggleIdInSet(
  current: ReadonlySet<string>,
  id: string,
  checked: boolean,
): Set<string> {
  const next = new Set(current);
  if (checked) next.add(id);
  else next.delete(id);
  return next;
}

export function setAllIds(
  ids: readonly string[],
  checked: boolean,
): Set<string> {
  return checked ? new Set(ids) : new Set();
}

export function summarizeApplyPlanByRule(
  items: readonly BudgetRuleApplyPlanItem[],
): { ruleId: string; count: number }[] {
  const map = new Map<string, number>();
  for (const item of items) {
    map.set(item.ruleId, (map.get(item.ruleId) ?? 0) + 1);
  }
  return [...map.entries()]
    .map(([ruleId, count]) => ({ ruleId, count }))
    .sort((a, b) => b.count - a.count);
}

export function serializeApplyPlanByRule(
  byRule: Map<string, number>,
): { ruleId: string; count: number }[] {
  return [...byRule.entries()]
    .map(([ruleId, count]) => ({ ruleId, count }))
    .sort((a, b) => b.count - a.count);
}
