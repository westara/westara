import { beforeEach, describe, expect, it, vi } from "vitest";

const patchMock = vi.fn();

vi.mock("@/lib/captain/budget/budget-entries-client-shared", () => ({
  patchBudgetEntryClient: (...args: unknown[]) => patchMock(...args),
}));

import { parseActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  ADJUST_ENVELOPE_CONFIRM_ONLY_ERROR,
  applyAdjustEnvelopeProposal,
} from "@/lib/captain/ai/ai-adjust-envelope-apply-client";

const envelope = parseActionProposal({
  id: "ae1",
  kind: "adjust_envelope",
  title: "Adjust envelope",
  preview: {
    count: 1,
    from: "200.00",
    to: "280.00",
    sampleIds: ["plan-1"],
  },
  applyPath: "/api/budget/entries/plan-1",
  payload: { category: "Groceries", amount: 280, year: 2026, month: 8 },
});

describe("applyAdjustEnvelopeProposal", () => {
  beforeEach(() => {
    patchMock.mockReset();
    patchMock.mockResolvedValue({});
  });

  it("Confirm PATCHes the existing envelope for the actor", async () => {
    expect(envelope).not.toBeNull();
    if (!envelope) return;
    const result = await applyAdjustEnvelopeProposal(envelope);
    expect(result.applied).toBe(1);
    expect(patchMock).toHaveBeenCalledWith("plan-1", { planned: 280 }, "me");
  });

  it("refuses to Apply any other ActionProposal kind", async () => {
    const createRule = parseActionProposal({
      id: "p-rule",
      kind: "create_rule",
      title: "Rule",
      preview: { count: 1, sampleIds: ["r1"] },
      applyPath: "/api/budget/rules",
      payload: { payeeContains: "REWE", category: "Groceries" },
    });
    expect(createRule).not.toBeNull();
    if (!createRule) return;
    await expect(applyAdjustEnvelopeProposal(createRule)).rejects.toThrow(
      ADJUST_ENVELOPE_CONFIRM_ONLY_ERROR,
    );
    expect(patchMock).not.toHaveBeenCalled();
  });
});
