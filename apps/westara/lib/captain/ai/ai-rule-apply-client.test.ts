import { beforeEach, describe, expect, it, vi } from "vitest";

const createMock = vi.fn();
const applyMock = vi.fn();

vi.mock("@/lib/captain/budget/budget-rules-client-shared", () => ({
  createBudgetRuleClient: (...args: unknown[]) => createMock(...args),
  applyBudgetRuleToPastClient: (...args: unknown[]) => applyMock(...args),
}));

import { parseActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  applyApplyRuleProposal,
  applyCreateRuleProposal,
  RULE_PROPOSAL_CONFIRM_ONLY_ERROR,
} from "@/lib/captain/ai/ai-rule-apply-client";

const createRule = parseActionProposal({
  id: "cr1",
  kind: "create_rule",
  title: "Create rule",
  preview: { count: 2, from: "rewe", to: "Groceries", sampleIds: ["tx-1"] },
  applyPath: "/api/budget/rules",
  payload: { payeeContains: "rewe", category: "Groceries" },
});

const applyRule = parseActionProposal({
  id: "ar1",
  kind: "apply_rule",
  title: "Apply rule",
  preview: { count: 1, from: "REWE", to: "Groceries", sampleIds: ["tx-1"] },
  applyPath: "/api/budget/rules/rule-1/apply",
  payload: { ruleId: "rule-1" },
});

describe("applyCreateRuleProposal", () => {
  beforeEach(() => {
    createMock.mockReset();
    applyMock.mockReset();
    createMock.mockResolvedValue({ row: { id: "rule-new" }, duplicates: [] });
  });

  it("Confirm calls the existing rules POST for the actor", async () => {
    expect(createRule).not.toBeNull();
    if (!createRule) return;
    const result = await applyCreateRuleProposal(createRule);
    expect(result.applied).toBe(1);
    expect(createMock).toHaveBeenCalledWith(
      { payeeContains: "rewe", category: "Groceries", source: "ai_ask" },
      "me",
    );
    expect(applyMock).not.toHaveBeenCalled();
  });

  it("refuses to Apply any other ActionProposal kind", async () => {
    expect(applyRule).not.toBeNull();
    if (!applyRule) return;
    await expect(applyCreateRuleProposal(applyRule)).rejects.toThrow(
      RULE_PROPOSAL_CONFIRM_ONLY_ERROR,
    );
    expect(createMock).not.toHaveBeenCalled();
  });
});

describe("applyApplyRuleProposal", () => {
  beforeEach(() => {
    createMock.mockReset();
    applyMock.mockReset();
    applyMock.mockResolvedValue({ updated: 3, matched: 3, changes: [] });
  });

  it("Confirm calls the existing rule apply POST for the actor", async () => {
    expect(applyRule).not.toBeNull();
    if (!applyRule) return;
    const result = await applyApplyRuleProposal(applyRule);
    expect(result.applied).toBe(3);
    expect(applyMock).toHaveBeenCalledWith("rule-1", { person: "me" });
    expect(createMock).not.toHaveBeenCalled();
  });
});
