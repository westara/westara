import { describe, expect, it } from "vitest";

import { parseActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  MARK_ATTRIBUTION_ACTOR_PERSON,
  markAttributionPatchPlan,
} from "@/lib/captain/ai/ai-mark-attribution-apply-shared";

const attribution = parseActionProposal({
  id: "ma:acc-1:joint",
  kind: "mark_attribution",
  title: "Mark “Giro” as joint",
  preview: {
    count: 1,
    from: "unassigned",
    to: "joint",
    sampleIds: ["acc-1"],
  },
  applyPath: "/api/settings/accounts/acc-1",
  payload: { accountId: "acc-1", attribution: "joint" },
});

describe("markAttributionPatchPlan", () => {
  it("plans Confirm against existing account PATCH, label only", () => {
    const plan = markAttributionPatchPlan(attribution);
    expect(plan).toEqual({
      id: "acc-1",
      path: "/api/settings/accounts/acc-1?person=me",
      patch: { attribution: "joint" },
    });
    expect(MARK_ATTRIBUTION_ACTOR_PERSON).toBe("me");
    expect(Object.keys(plan?.patch ?? {})).toEqual(["attribution"]);
    expect(JSON.stringify(plan)).not.toMatch(/user_id|userId/);
  });

  it("plans Confirm against another member only when person is that uuid", () => {
    const person = "11111111-1111-4111-8111-111111111111";
    const plan = markAttributionPatchPlan(attribution, person);
    expect(plan?.path).toBe(`/api/settings/accounts/acc-1?person=${person}`);
    expect(plan?.patch).toEqual({ attribution: "joint" });
    expect(JSON.stringify(plan?.patch)).not.toMatch(/user_id|userId/);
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
    expect(markAttributionPatchPlan(createRule)).toBeNull();
  });
});
