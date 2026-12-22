/**
 * Pure helpers for learn-on-edit Autopilot prompts after a category change.
 */

import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetRuleRow,
  findMatchingBudgetRule,
  payeeContainsFromDescription,
} from "@/lib/captain/budget/budget-rules-shared";
import {
  type BudgetSplitRole,
  budgetSplitCategorizeIsNoOp,
} from "@/lib/captain/budget/budget-split-shared";

export type LearnOnEditOffer = {
  payeeContains: string;
  category: string;
  flow: BudgetFlow;
  amount: number | null;
};

/** SessionStorage key — one toast per needle+category per browser session. */
export function learnOnEditSessionKey(
  payeeContains: string,
  category: string,
): string {
  return `captain.autopilot.learn-on-edit.${payeeContains.trim().toLowerCase()}::${category.trim().toLowerCase()}`;
}

export function wasLearnOnEditOfferedThisSession(key: string): boolean {
  if (typeof sessionStorage === "undefined") return false;
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function markLearnOnEditOfferedThisSession(key: string): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(key, "1");
  } catch {
    // private mode / quota
  }
}

/**
 * When the user recategorizes a payee, offer a durable rule only if no correct
 * covering rule already exists.
 */
export function buildLearnOnEditOffer(input: {
  priorCategory: string;
  nextCategory: string;
  payee: string;
  flow: BudgetFlow;
  amount: number;
  existingRules?: readonly BudgetRuleRow[];
  splitRole?: BudgetSplitRole | null;
}): LearnOnEditOffer | null {
  if (budgetSplitCategorizeIsNoOp(input)) return null;
  if (input.priorCategory === input.nextCategory) return null;
  if (!input.nextCategory.trim()) return null;

  const payeeContains = payeeContainsFromDescription(input.payee);
  if (payeeContains.length < 2) return null;

  if (input.existingRules && input.existingRules.length > 0) {
    const match = findMatchingBudgetRule([...input.existingRules], {
      payee: input.payee,
      amount: input.amount,
      flow: input.flow,
    });
    if (
      match &&
      match.category === input.nextCategory &&
      match.flow === input.flow
    ) {
      return null;
    }
  }

  return {
    payeeContains,
    category: input.nextCategory,
    flow: input.flow,
    amount:
      Number.isFinite(input.amount) && input.amount > 0 ? input.amount : null,
  };
}
