import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BudgetRuleApplyChange } from "@/lib/captain/budget/budget-rules-apply-plan-shared";
import {
  BudgetRuleDuplicateError,
  type createBudgetRuleClient as CreateBudgetRuleClient,
} from "@/lib/captain/budget/budget-rules-client-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";

const {
  createBudgetRuleClient,
  deleteBudgetRuleClient,
  applyBudgetRuleToPastClient,
  restoreBudgetRuleApplyChanges,
  reapplyBudgetRuleApplyChanges,
} = vi.hoisted(() => ({
  createBudgetRuleClient: vi.fn(),
  deleteBudgetRuleClient: vi.fn(),
  applyBudgetRuleToPastClient: vi.fn(),
  restoreBudgetRuleApplyChanges: vi.fn(),
  reapplyBudgetRuleApplyChanges: vi.fn(),
}));

vi.mock("@/lib/captain/budget/budget-rules-client-shared", async () => {
  const actual = await vi.importActual<
    typeof import("@/lib/captain/budget/budget-rules-client-shared")
  >("@/lib/captain/budget/budget-rules-client-shared");
  return {
    ...actual,
    createBudgetRuleClient: (
      ...args: Parameters<typeof CreateBudgetRuleClient>
    ) => createBudgetRuleClient(...args),
    deleteBudgetRuleClient: (...args: [string]) =>
      deleteBudgetRuleClient(...args),
    applyBudgetRuleToPastClient: (...args: [string, unknown]) =>
      applyBudgetRuleToPastClient(...args),
  };
});

vi.mock("@/lib/captain/budget/budget-rules-undo-shared", () => ({
  restoreBudgetRuleApplyChanges: (...args: [BudgetRuleApplyChange[]]) =>
    restoreBudgetRuleApplyChanges(...args),
  reapplyBudgetRuleApplyChanges: (...args: [BudgetRuleApplyChange[]]) =>
    reapplyBudgetRuleApplyChanges(...args),
}));

import {
  commitBudgetMerkenPlan,
  redoBudgetMerkenCommit,
  undoBudgetMerkenCommit,
} from "@/lib/captain/budget/budget-merken-commit-client";
import type { BudgetMerkenSavePlan } from "@/lib/captain/budget/budget-merken-save-shared";

function rule(
  partial: Partial<BudgetRuleRow> & Pick<BudgetRuleRow, "id" | "category">,
): BudgetRuleRow {
  return {
    payeeContains: "rewe",
    amountMin: null,
    amountMax: null,
    flow: "expense",
    priority: 100,
    lastAppliedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...partial,
  };
}

const CHANGE: BudgetRuleApplyChange = {
  transactionId: "tx-1",
  fromCategory: "other",
  fromFlow: "expense",
  toCategory: "groceries",
  toFlow: "expense",
};

const CREATE_PLAN: BudgetMerkenSavePlan = {
  createPattern: "rewe",
  applyRuleId: null,
  applyScope: "month",
  blockedDuplicate: false,
};

function commit(plan: BudgetMerkenSavePlan = CREATE_PLAN) {
  return commitBudgetMerkenPlan({
    plan,
    category: "groceries",
    flow: "expense",
    periodYear: 2026,
    periodMonth: 10,
  });
}

beforeEach(() => {
  createBudgetRuleClient.mockReset();
  deleteBudgetRuleClient.mockReset();
  applyBudgetRuleToPastClient.mockReset();
  restoreBudgetRuleApplyChanges.mockReset();
  reapplyBudgetRuleApplyChanges.mockReset();
  deleteBudgetRuleClient.mockResolvedValue(undefined);
  restoreBudgetRuleApplyChanges.mockResolvedValue(undefined);
  reapplyBudgetRuleApplyChanges.mockResolvedValue(undefined);
  applyBudgetRuleToPastClient.mockResolvedValue({
    updated: 1,
    matched: 1,
    changes: [CHANGE],
  });
});

describe("commitBudgetMerkenPlan", () => {
  it("reuses an exact twin, applies the month, and Undo leaves the rule", async () => {
    const existing = rule({ id: "rule-1", category: "groceries" });
    createBudgetRuleClient.mockResolvedValue({
      row: existing,
      duplicates: [existing],
    });

    const result = await commit();

    expect(result.createdRuleId).toBeNull();
    expect(result.createdRule).toBeNull();
    expect(result.appliedCount).toBe(1);
    expect(result.changes).toEqual([CHANGE]);
    expect(result.failed).toBeNull();
    expect(applyBudgetRuleToPastClient).toHaveBeenCalledWith("rule-1", {
      fromDate: "2026-10-01",
      toDate: "2026-10-31",
    });

    await undoBudgetMerkenCommit(result);
    expect(restoreBudgetRuleApplyChanges).toHaveBeenCalledWith([CHANGE]);
    expect(deleteBudgetRuleClient).not.toHaveBeenCalled();

    await redoBudgetMerkenCommit(result);
    expect(createBudgetRuleClient).toHaveBeenCalledTimes(1);
    expect(reapplyBudgetRuleApplyChanges).toHaveBeenCalledWith([CHANGE]);
  });

  it("Undo deletes a rule this save created, after restoring bookings", async () => {
    const created = rule({ id: "rule-new", category: "groceries" });
    createBudgetRuleClient.mockResolvedValue({
      row: created,
      duplicates: [],
    });

    const result = await commit();
    expect(result.createdRuleId).toBe("rule-new");
    expect(result.createdRule).toEqual({
      payeeContains: "rewe",
      category: "groceries",
      flow: "expense",
    });

    await undoBudgetMerkenCommit(result);
    expect(restoreBudgetRuleApplyChanges).toHaveBeenCalledWith([CHANGE]);
    expect(deleteBudgetRuleClient).toHaveBeenCalledWith("rule-new");
    expect(
      restoreBudgetRuleApplyChanges.mock.invocationCallOrder[0],
    ).toBeLessThan(deleteBudgetRuleClient.mock.invocationCallOrder[0] ?? 0);
  });

  it("treats a different-category duplicate as rule exists and does not Undo-delete it", async () => {
    createBudgetRuleClient.mockRejectedValue(
      new BudgetRuleDuplicateError("rule-other"),
    );

    const result = await commit();

    expect(result.failed).toBe("rule");
    expect(result.duplicateRuleId).toBe("rule-other");
    expect(result.createdRuleId).toBeNull();
    expect(result.appliedCount).toBe(0);
    expect(applyBudgetRuleToPastClient).not.toHaveBeenCalled();

    await undoBudgetMerkenCommit(result);
    expect(deleteBudgetRuleClient).not.toHaveBeenCalled();
    expect(restoreBudgetRuleApplyChanges).not.toHaveBeenCalled();
  });

  it("does not create or apply when the plan already blocked another category", async () => {
    const result = await commit({
      createPattern: null,
      applyRuleId: null,
      applyScope: null,
      blockedDuplicate: true,
    });

    expect(result.blockedDuplicate).toBe(true);
    expect(result.createdRuleId).toBeNull();
    expect(createBudgetRuleClient).not.toHaveBeenCalled();
    expect(applyBudgetRuleToPastClient).not.toHaveBeenCalled();
  });
});
