import { describe, expect, it } from "vitest";

import { parseActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  ADJUST_ENVELOPE_ACTOR_PERSON,
  adjustEnvelopePatchPlan,
} from "@/lib/captain/ai/ai-adjust-envelope-apply-shared";

const envelope = parseActionProposal({
  id: "ae1",
  kind: "adjust_envelope",
  title: "Adjust envelope: Groceries",
  preview: {
    count: 1,
    from: "200.00",
    to: "280.00",
    sampleIds: ["plan-1"],
  },
  applyPath: "/api/budget/entries/plan-1",
  payload: { category: "Groceries", amount: 280, year: 2026, month: 8 },
});

describe("adjustEnvelopePatchPlan", () => {
  it("plans Confirm against existing envelope PATCH, actor-only", () => {
    const plan = adjustEnvelopePatchPlan(envelope);
    expect(plan).toEqual([
      {
        id: "plan-1",
        path: "/api/budget/entries/plan-1?person=me",
        patch: { planned: 280 },
      },
    ]);
    expect(ADJUST_ENVELOPE_ACTOR_PERSON).toBe("me");
    expect(plan[0]?.path).not.toMatch(/person=[0-9a-f-]{36}/i);
  });

  it("does not plan Apply for other kinds", () => {
    const createRule = parseActionProposal({
      id: "p-rule",
      kind: "create_rule",
      title: "Rule",
      preview: { count: 1, sampleIds: ["r1"] },
      applyPath: "/api/budget/rules",
      payload: { payeeContains: "REWE", category: "Groceries" },
    });
    expect(adjustEnvelopePatchPlan(createRule)).toEqual([]);
  });
});
