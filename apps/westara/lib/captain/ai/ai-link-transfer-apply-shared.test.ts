import { describe, expect, it } from "vitest";

import { parseActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  LINK_TRANSFER_ACTOR_PERSON,
  linkTransferPatchPlan,
} from "@/lib/captain/ai/ai-link-transfer-apply-shared";

const linkTransfer = parseActionProposal({
  id: "lt1",
  kind: "link_transfer",
  title: "Link transfer: 120.00",
  preview: {
    count: 2,
    from: "VISA",
    to: "Sparkasse",
    sampleIds: ["tx-out", "tx-in"],
  },
  applyPath: "/api/budget/transactions",
  payload: { fromId: "tx-out", toId: "tx-in" },
});

describe("linkTransferPatchPlan", () => {
  it("plans Confirm against existing Actuals PATCH, actor-only", () => {
    const plan = linkTransferPatchPlan(linkTransfer);
    expect(plan).toEqual([
      {
        id: "tx-out",
        path: "/api/budget/transactions/tx-out?person=me",
        patch: { category: "Account transfer", flow: "expense" },
      },
      {
        id: "tx-in",
        path: "/api/budget/transactions/tx-in?person=me",
        patch: { category: "Account transfer", flow: "income" },
      },
    ]);
    expect(LINK_TRANSFER_ACTOR_PERSON).toBe("me");
    for (const step of plan) {
      expect(step.path).toContain("person=me");
      expect(step.path).not.toMatch(/person=[0-9a-f-]{36}/i);
    }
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
    expect(linkTransferPatchPlan(createRule)).toEqual([]);
  });
});
