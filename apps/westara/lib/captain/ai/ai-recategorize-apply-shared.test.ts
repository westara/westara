import { describe, expect, it } from "vitest";

import {
  parseActionProposal,
  RECATEGORIZE_APPLY_PATH,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  RECATEGORIZE_ACTOR_PERSON,
  recategorizePatchPlan,
} from "@/lib/captain/ai/ai-recategorize-apply-shared";

const recategorize = parseActionProposal({
  id: "r1",
  kind: "recategorize",
  title: "Recategorize 2: Miscellaneous → Groceries",
  preview: {
    count: 2,
    from: "Miscellaneous",
    to: "Groceries",
    sampleIds: ["tx-1", "tx-2"],
  },
  applyPath: RECATEGORIZE_APPLY_PATH,
  payload: { transactionIds: ["tx-1", "tx-2"], category: "Groceries" },
});

describe("recategorizePatchPlan", () => {
  it("plans Confirm against the existing Actuals PATCH, actor-only", () => {
    expect(recategorize).not.toBeNull();
    const plan = recategorizePatchPlan(recategorize);
    expect(plan).toEqual([
      {
        id: "tx-1",
        path: "/api/budget/transactions/tx-1?person=me",
        patch: { category: "Groceries" },
      },
      {
        id: "tx-2",
        path: "/api/budget/transactions/tx-2?person=me",
        patch: { category: "Groceries" },
      },
    ]);
    expect(RECATEGORIZE_ACTOR_PERSON).toBe("me");
    for (const step of plan) {
      expect(step.path).toContain("person=me");
      expect(step.path).not.toMatch(/person=[0-9a-f-]{36}/i);
      expect(step.path.startsWith("/api/budget/transactions/")).toBe(true);
    }
  });

  it("plans Confirm against another member only when person is that uuid", () => {
    const person = "11111111-1111-4111-8111-111111111111";
    const plan = recategorizePatchPlan(recategorize, person);
    expect(plan[0]?.path).toBe(
      `/api/budget/transactions/tx-1?person=${person}`,
    );
    expect(plan[1]?.path).toBe(
      `/api/budget/transactions/tx-2?person=${person}`,
    );
  });

  it("does not plan Apply when category is an Ask protected placeholder", () => {
    const masked = parseActionProposal({
      id: "r-masked",
      kind: "recategorize",
      title: "Bad",
      preview: {
        count: 1,
        from: "Miscellaneous",
        to: "Geschützte Kategorie 1",
        sampleIds: ["tx-1"],
      },
      applyPath: RECATEGORIZE_APPLY_PATH,
      payload: { transactionIds: ["tx-1"], category: "Geschützte Kategorie 1" },
    });
    expect(recategorizePatchPlan(masked)).toEqual([]);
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
    expect(recategorizePatchPlan(createRule)).toEqual([]);
  });
});
