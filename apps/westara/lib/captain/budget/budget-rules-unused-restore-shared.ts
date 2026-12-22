/**
 * Undo payload for an unused rule. Bookings are not part of the write.
 * A unique violation leaves the deleted row deleted.
 */

import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import { normalizeRulePattern } from "@/lib/captain/budget/budget-rule-conflicts-shared";
import type {
  BudgetRuleRow,
  BudgetRuleSource,
} from "@/lib/captain/budget/budget-rules-shared";

export type BudgetRuleUnusedRestore = {
  id: string;
  payeeContains: string;
  amountMin: number | null;
  amountMax: number | null;
  displayPayee: string | null;
  destinationAccountId: string | null;
  linkedContractId: string | null;
  category: string;
  flow: BudgetFlow;
  priority: number;
  source: BudgetRuleSource | null;
  createdAt: string;
  lastAppliedAt: string | null;
};

export function unusedRuleSnapshot(
  rule: BudgetRuleRow,
): BudgetRuleUnusedRestore {
  const flow: BudgetFlow = rule.flow === "income" ? "income" : "expense";
  return {
    id: rule.id,
    payeeContains: rule.payeeContains,
    amountMin: rule.amountMin,
    amountMax: rule.amountMax,
    displayPayee: rule.displayPayee ?? null,
    destinationAccountId: rule.destinationAccountId ?? null,
    linkedContractId: rule.linkedContractId ?? null,
    category: rule.category,
    flow,
    priority: rule.priority,
    source: rule.source ?? null,
    createdAt: rule.createdAt,
    lastAppliedAt: rule.lastAppliedAt,
  };
}

/** Calendar day of the stamp. Does not claim a match count. */
export function unusedRuleAppliedDate(lastAppliedAt: string): string {
  const day = lastAppliedAt.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : lastAppliedAt;
}

export function unusedRuleConfirmMessage(
  lastAppliedAt: string | null,
  copy: { never: string; applied: (date: string) => string },
): string {
  if (lastAppliedAt == null) return copy.never;
  return copy.applied(unusedRuleAppliedDate(lastAppliedAt));
}

export function unusedRuleInsertValues(
  userId: string,
  input: BudgetRuleUnusedRestore,
) {
  return {
    id: input.id,
    userId,
    payeeContains: input.payeeContains,
    amountMin: input.amountMin != null ? String(input.amountMin) : null,
    amountMax: input.amountMax != null ? String(input.amountMax) : null,
    displayPayee: input.displayPayee,
    destinationAccountId: input.destinationAccountId,
    linkedContractId: input.linkedContractId,
    category: input.category,
    flow: input.flow,
    priority: input.priority,
    source: input.source,
    normalizedPattern: normalizeRulePattern(input.payeeContains) || null,
    superseded: false as const,
    createdAt: new Date(input.createdAt),
    lastAppliedAt: input.lastAppliedAt ? new Date(input.lastAppliedAt) : null,
  };
}

export function restoreUnusedRuleInMemory(input: {
  rules: readonly BudgetRuleRow[];
  bookings: readonly { id: string; category: string }[];
  snapshot: BudgetRuleUnusedRestore;
  uniqueViolation: boolean;
}): {
  rules: BudgetRuleRow[];
  bookings: { id: string; category: string }[];
  restored: BudgetRuleRow | null;
} {
  const bookings = input.bookings.map((row) => ({
    id: row.id,
    category: row.category,
  }));
  if (input.uniqueViolation) {
    return { rules: [...input.rules], bookings, restored: null };
  }
  const restored: BudgetRuleRow = {
    id: input.snapshot.id,
    payeeContains: input.snapshot.payeeContains,
    amountMin: input.snapshot.amountMin,
    amountMax: input.snapshot.amountMax,
    displayPayee: input.snapshot.displayPayee,
    destinationAccountId: input.snapshot.destinationAccountId,
    linkedContractId: input.snapshot.linkedContractId,
    category: input.snapshot.category,
    flow: input.snapshot.flow,
    priority: input.snapshot.priority,
    source: input.snapshot.source,
    createdAt: input.snapshot.createdAt,
    lastAppliedAt: input.snapshot.lastAppliedAt,
  };
  return { rules: [...input.rules, restored], bookings, restored };
}
