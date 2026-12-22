/** What the booking sheet should do with Merken when Aktualisieren is pressed. */

import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";

export type BudgetMerkenSaveScope = "booking" | "month" | "year";

export type BudgetMerkenSaveRuleRef = {
  id: string;
  category: string;
  flow: BudgetFlow;
};

export type BudgetMerkenSaveInput = {
  /** Checkbox. Ignored when a rule already agrees with this category. */
  remember: boolean;
  scope: BudgetMerkenSaveScope;
  pattern: string;
  category: string;
  flow: BudgetFlow;
  coveringAgrees: boolean;
  covering: BudgetMerkenSaveRuleRef | null;
  exactMatch: BudgetMerkenSaveRuleRef | null;
};

export type BudgetMerkenSavePlan = {
  /** Needle to create. Null reuses an existing rule or skips Merken. */
  createPattern: string | null;
  /** Existing rule to apply. Ignored when `createPattern` is set. */
  applyRuleId: string | null;
  applyScope: "month" | "year" | null;
  /**
   * The chosen needle is already a rule for another category.
   * Save the booking only — do not create a second rule or rewrite history.
   */
  blockedDuplicate: boolean;
};

function sameCategory(
  rule: BudgetMerkenSaveRuleRef | null,
  category: string,
  flow: BudgetFlow,
): rule is BudgetMerkenSaveRuleRef {
  return rule != null && rule.category === category && rule.flow === flow;
}

function applyScopeOf(scope: BudgetMerkenSaveScope): "month" | "year" | null {
  return scope === "booking" ? null : scope;
}

/**
 * Draft choices from the booking sheet. Nothing here writes.
 * A period is applied only when the sheet saves.
 */
export function planBudgetMerkenSave(
  input: BudgetMerkenSaveInput,
): BudgetMerkenSavePlan {
  const applyScope = applyScopeOf(input.scope);
  const pattern = input.pattern.trim().toLowerCase();
  const exact = input.exactMatch;
  const exactAgrees = sameCategory(exact, input.category, input.flow);

  if (input.coveringAgrees) {
    const ruleId = exactAgrees ? exact.id : (input.covering?.id ?? null);
    return {
      createPattern: null,
      applyRuleId: ruleId && applyScope ? ruleId : null,
      applyScope: ruleId && applyScope ? applyScope : null,
      blockedDuplicate: false,
    };
  }

  if (!input.remember) {
    return {
      createPattern: null,
      applyRuleId: null,
      applyScope: null,
      blockedDuplicate: false,
    };
  }

  if (exact && !exactAgrees) {
    return {
      createPattern: null,
      applyRuleId: null,
      applyScope: null,
      blockedDuplicate: true,
    };
  }

  if (exactAgrees) {
    return {
      createPattern: null,
      applyRuleId: applyScope ? exact.id : null,
      applyScope,
      blockedDuplicate: false,
    };
  }

  if (pattern.length < 2) {
    return {
      createPattern: null,
      applyRuleId: null,
      applyScope: null,
      blockedDuplicate: false,
    };
  }

  return {
    createPattern: pattern,
    applyRuleId: null,
    applyScope,
    blockedDuplicate: false,
  };
}
