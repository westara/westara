import { describe, expect, it } from "vitest";

import { parseActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  applyRuleApplyPlan,
  createRuleApplyPlan,
  RULE_PROPOSAL_ACTOR_PERSON,
} from "@/lib/captain/ai/ai-rule-apply-shared";

const createRule = parseActionProposal({
  id: "cr1",
  kind: "create_rule",
  title: "Create rule: “rewe” → Groceries",
  preview: {
    count: 2,
    from: "rewe",
    to: "Groceries",
    sampleIds: ["tx-1", "tx-2"],
  },
  applyPath: "/api/budget/rules",
  payload: { payeeContains: "rewe", category: "Groceries" },
});

const applyRule = parseActionProposal({
  id: "ar1",
  kind: "apply_rule",
  title: "Apply rule: “REWE” → Groceries",
  preview: {
    count: 1,
    from: "REWE",
    to: "Groceries",
    sampleIds: ["tx-1"],
  },
  applyPath: "/api/budget/rules/rule-1/apply",
  payload: { ruleId: "rule-1" },
});

describe("createRuleApplyPlan", () => {
  it("plans Confirm against POST /api/budget/rules?person=me", () => {
    const plan = createRuleApplyPlan(createRule);
    expect(plan).toEqual({
      path: "/api/budget/rules?person=me",
      body: { payeeContains: "rewe", category: "Groceries" },
    });
    expect(RULE_PROPOSAL_ACTOR_PERSON).toBe("me");
    expect(plan?.path).not.toMatch(/person=[0-9a-f-]{36}/i);
  });

  it("plans create_rule against another member when person is that uuid", () => {
    const person = "11111111-1111-4111-8111-111111111111";
    const plan = createRuleApplyPlan(createRule, person);
    expect(plan?.path).toBe(`/api/budget/rules?person=${person}`);
  });

  it("does not plan create_rule Apply for other kinds", () => {
    expect(createRuleApplyPlan(applyRule)).toBeNull();
  });
});

describe("applyRuleApplyPlan", () => {
  it("plans Confirm against POST /api/budget/rules/:id/apply?person=me", () => {
    const plan = applyRuleApplyPlan(applyRule);
    expect(plan).toEqual({
      ruleId: "rule-1",
      path: "/api/budget/rules/rule-1/apply?person=me",
    });
    expect(plan?.path).not.toMatch(/person=[0-9a-f-]{36}/i);
  });

  it("does not plan apply_rule Apply for other kinds", () => {
    expect(applyRuleApplyPlan(createRule)).toBeNull();
  });
});
