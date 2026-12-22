/** Run a Merken plan after the booking sheet has saved the line. */

import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetMerkenSavePlan } from "@/lib/captain/budget/budget-merken-save-shared";
import type { BudgetRuleApplyChange } from "@/lib/captain/budget/budget-rules-apply-plan-shared";
import {
  applyBudgetRuleToPastClient,
  budgetRuleDuplicateFromUnknown,
  createBudgetRuleClient,
  deleteBudgetRuleClient,
} from "@/lib/captain/budget/budget-rules-client-shared";
import { budgetRuleApplyDateRange } from "@/lib/captain/budget/budget-rules-shared";
import {
  reapplyBudgetRuleApplyChanges,
  restoreBudgetRuleApplyChanges,
} from "@/lib/captain/budget/budget-rules-undo-shared";

export type BudgetMerkenCommitResult = {
  appliedCount: number;
  changes: BudgetRuleApplyChange[];
  createdRuleId: string | null;
  createdRule: {
    payeeContains: string;
    category: string;
    flow: BudgetFlow;
  } | null;
  blockedDuplicate: boolean;
  /** RULE_DUPLICATE existing id when create hit an exact twin. */
  duplicateRuleId: string | null;
  failed: "rule" | "apply" | null;
};

const EMPTY_COMMIT: BudgetMerkenCommitResult = {
  appliedCount: 0,
  changes: [],
  createdRuleId: null,
  createdRule: null,
  blockedDuplicate: false,
  duplicateRuleId: null,
  failed: null,
};

function applyRange(
  scope: "month" | "year",
  year: number | undefined,
  month: number | undefined,
): { fromDate: string; toDate: string } | null {
  if (year == null || month == null) return null;
  if (!Number.isInteger(year) || year < 1990 || year > 2100) return null;
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  return budgetRuleApplyDateRange(scope, year, month);
}

export async function commitBudgetMerkenPlan(input: {
  plan: BudgetMerkenSavePlan;
  category: string;
  flow: BudgetFlow;
  periodYear?: number;
  periodMonth?: number;
}): Promise<BudgetMerkenCommitResult> {
  if (input.plan.blockedDuplicate) {
    return { ...EMPTY_COMMIT, blockedDuplicate: true };
  }
  if (!input.plan.createPattern && !input.plan.applyScope) {
    return EMPTY_COMMIT;
  }

  let ruleId = input.plan.applyRuleId;
  let createdRuleId: string | null = null;
  let createdRule: BudgetMerkenCommitResult["createdRule"] = null;

  if (input.plan.createPattern) {
    try {
      const created = await createBudgetRuleClient({
        payeeContains: input.plan.createPattern,
        category: input.category,
        flow: input.flow,
        amountMin: null,
        amountMax: null,
        source: "merken",
        // An exact twin that already files this category is the rule the user
        // asked for: reuse it and still apply the chosen period (no 409 dead end).
        onConflict: "use_existing",
      });
      // use_existing returns only an exact twin (same needle, flow, category,
      // amount band), and that twin is inside `duplicates`. A different category
      // is not that twin: the plan blocks it, or create returns 409. Undo must
      // never delete a reused rule.
      const reused = created.duplicates.some((r) => r.id === created.row.id);
      ruleId = created.row.id;
      if (!reused) {
        createdRuleId = created.row.id;
        createdRule = {
          payeeContains: input.plan.createPattern,
          category: input.category,
          flow: input.flow,
        };
      }
    } catch (err) {
      const duplicate = budgetRuleDuplicateFromUnknown(err);
      if (duplicate) {
        return {
          ...EMPTY_COMMIT,
          duplicateRuleId: duplicate.existingRuleId,
          failed: "rule",
        };
      }
      return { ...EMPTY_COMMIT, failed: "rule" };
    }
  }

  if (!input.plan.applyScope || !ruleId) {
    return {
      ...EMPTY_COMMIT,
      createdRuleId,
      createdRule,
    };
  }

  const range = applyRange(
    input.plan.applyScope,
    input.periodYear,
    input.periodMonth,
  );
  if (!range) {
    return { ...EMPTY_COMMIT, createdRuleId, createdRule };
  }

  try {
    const applied = await applyBudgetRuleToPastClient(ruleId, range);
    return {
      appliedCount: applied.updated,
      changes: applied.changes,
      createdRuleId,
      createdRule,
      blockedDuplicate: false,
      duplicateRuleId: null,
      failed: null,
    };
  } catch {
    return {
      ...EMPTY_COMMIT,
      createdRuleId,
      createdRule,
      failed: "apply",
    };
  }
}

/** Reverse a Merken commit: restore rewritten bookings, then drop a rule this save created. */
export async function undoBudgetMerkenCommit(
  result: BudgetMerkenCommitResult,
): Promise<void> {
  if (result.changes.length > 0) {
    await restoreBudgetRuleApplyChanges(result.changes);
  }
  if (result.createdRuleId) {
    try {
      await deleteBudgetRuleClient(result.createdRuleId);
    } catch {
      // Already gone. Booking restore still stands.
    }
  }
}

/** Redo a Merken commit. Recreate stores the new id on `result` for a later undo. */
export async function redoBudgetMerkenCommit(
  result: BudgetMerkenCommitResult,
): Promise<void> {
  if (result.createdRule) {
    const created = await createBudgetRuleClient({
      payeeContains: result.createdRule.payeeContains,
      category: result.createdRule.category,
      flow: result.createdRule.flow,
      amountMin: null,
      amountMax: null,
      source: "merken",
      onConflict: "use_existing",
    });
    result.createdRuleId = created.row.id;
  }
  if (result.changes.length > 0) {
    await reapplyBudgetRuleApplyChanges(result.changes);
  }
}
