import { beforeEach, describe, expect, it, vi } from "vitest";

const patchMock = vi.fn();

vi.mock("@/lib/captain/budget/budget-transactions-client-shared", () => ({
  patchBudgetTransactionClient: (...args: unknown[]) => patchMock(...args),
}));

import { parseActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  applyLinkTransferProposal,
  LINK_TRANSFER_CONFIRM_ONLY_ERROR,
} from "@/lib/captain/ai/ai-link-transfer-apply-client";

const linkTransfer = parseActionProposal({
  id: "lt1",
  kind: "link_transfer",
  title: "Link transfer",
  preview: {
    count: 2,
    from: "VISA",
    to: "Sparkasse",
    sampleIds: ["tx-out", "tx-in"],
  },
  applyPath: "/api/budget/transactions",
  payload: { fromId: "tx-out", toId: "tx-in" },
});

describe("applyLinkTransferProposal", () => {
  beforeEach(() => {
    patchMock.mockReset();
    patchMock.mockResolvedValue({});
  });

  it("Confirm PATCHes both actor legs as Account transfer", async () => {
    expect(linkTransfer).not.toBeNull();
    if (!linkTransfer) return;
    const result = await applyLinkTransferProposal(linkTransfer);
    expect(result.applied).toBe(2);
    expect(patchMock).toHaveBeenNthCalledWith(
      1,
      "tx-out",
      { category: "Account transfer", flow: "expense" },
      "me",
    );
    expect(patchMock).toHaveBeenNthCalledWith(
      2,
      "tx-in",
      { category: "Account transfer", flow: "income" },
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
    await expect(applyLinkTransferProposal(createRule)).rejects.toThrow(
      LINK_TRANSFER_CONFIRM_ONLY_ERROR,
    );
    expect(patchMock).not.toHaveBeenCalled();
  });
});
