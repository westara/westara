import { beforeEach, describe, expect, it, vi } from "vitest";

const patchMock = vi.fn();

vi.mock("@/lib/captain/budget/budget-transactions-client-shared", () => ({
  patchBudgetTransactionClient: (...args: unknown[]) => patchMock(...args),
}));

import { parseActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  applyRecategorizeProposal,
  RECATEGORIZE_CONFIRM_ONLY_ERROR,
} from "@/lib/captain/ai/ai-recategorize-apply-client";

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
  applyPath: "/api/budget/transactions",
  payload: { transactionIds: ["tx-1", "tx-2"], category: "Groceries" },
});

describe("applyRecategorizeProposal", () => {
  beforeEach(() => {
    patchMock.mockReset();
    patchMock.mockResolvedValue({});
  });

  it("Confirm calls the existing transaction PATCH for each own-row id", async () => {
    expect(recategorize).not.toBeNull();
    if (!recategorize) return;
    const result = await applyRecategorizeProposal(recategorize);
    expect(result.applied).toBe(2);
    expect(patchMock).toHaveBeenCalledTimes(2);
    expect(patchMock).toHaveBeenNthCalledWith(
      1,
      "tx-1",
      { category: "Groceries" },
      "me",
    );
    expect(patchMock).toHaveBeenNthCalledWith(
      2,
      "tx-2",
      { category: "Groceries" },
      "me",
    );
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
    await expect(applyRecategorizeProposal(createRule)).rejects.toThrow(
      RECATEGORIZE_CONFIRM_ONLY_ERROR,
    );
    expect(patchMock).not.toHaveBeenCalled();
  });

  it("Confirm on another person uses that uuid, not a Me remap", async () => {
    expect(recategorize).not.toBeNull();
    if (!recategorize) return;
    const person = "11111111-1111-4111-8111-111111111111";
    await applyRecategorizeProposal(recategorize, person);
    expect(patchMock).toHaveBeenNthCalledWith(
      1,
      "tx-1",
      { category: "Groceries" },
      person,
    );
    expect(patchMock).toHaveBeenNthCalledWith(
      2,
      "tx-2",
      { category: "Groceries" },
      person,
    );
  });
});
