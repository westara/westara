import { beforeEach, describe, expect, it, vi } from "vitest";

const recategorizeMock = vi.fn();
const createRuleMock = vi.fn();
const applyRuleMock = vi.fn();

vi.mock("@/lib/captain/ai/ai-recategorize-apply-client", () => ({
  applyRecategorizeProposal: (...args: unknown[]) => recategorizeMock(...args),
}));

vi.mock("@/lib/captain/ai/ai-rule-apply-client", () => ({
  applyCreateRuleProposal: (...args: unknown[]) => createRuleMock(...args),
  applyApplyRuleProposal: (...args: unknown[]) => applyRuleMock(...args),
}));

const linkTransferMock = vi.fn();

vi.mock("@/lib/captain/ai/ai-link-transfer-apply-client", () => ({
  applyLinkTransferProposal: (...args: unknown[]) => linkTransferMock(...args),
}));

const adjustEnvelopeMock = vi.fn();

vi.mock("@/lib/captain/ai/ai-adjust-envelope-apply-client", () => ({
  applyAdjustEnvelopeProposal: (...args: unknown[]) =>
    adjustEnvelopeMock(...args),
}));

const prepareExportMock = vi.fn();

vi.mock("@/lib/captain/ai/ai-prepare-export-apply-client", () => ({
  applyPrepareExportProposal: (...args: unknown[]) =>
    prepareExportMock(...args),
}));

const markAttributionMock = vi.fn();

vi.mock("@/lib/captain/ai/ai-mark-attribution-apply-client", () => ({
  applyMarkAttributionProposal: (...args: unknown[]) =>
    markAttributionMock(...args),
}));

import {
  applyConfirmableActionProposal,
  PHASE_C_CONFIRM_ONLY_ERROR,
} from "@/lib/captain/ai/ai-action-proposal-apply-client";
import { parseActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";

const attribution = parseActionProposal({
  id: "p-attr",
  kind: "mark_attribution",
  title: "Attribution",
  preview: { count: 1, sampleIds: ["a1"] },
  applyPath: "/api/settings/accounts",
  payload: { accountId: "acc-1", attribution: "mine" },
});

describe("applyConfirmableActionProposal", () => {
  beforeEach(() => {
    recategorizeMock.mockReset();
    createRuleMock.mockReset();
    applyRuleMock.mockReset();
    linkTransferMock.mockReset();
    adjustEnvelopeMock.mockReset();
    prepareExportMock.mockReset();
    markAttributionMock.mockReset();
  });

  it("does not Apply type-only kinds", async () => {
    expect(attribution).not.toBeNull();
    if (!attribution) return;
    await expect(applyConfirmableActionProposal(attribution)).rejects.toThrow(
      PHASE_C_CONFIRM_ONLY_ERROR,
    );
    expect(recategorizeMock).not.toHaveBeenCalled();
    expect(createRuleMock).not.toHaveBeenCalled();
    expect(applyRuleMock).not.toHaveBeenCalled();
    expect(linkTransferMock).not.toHaveBeenCalled();
    expect(adjustEnvelopeMock).not.toHaveBeenCalled();
    expect(prepareExportMock).not.toHaveBeenCalled();
    expect(markAttributionMock).not.toHaveBeenCalled();
  });

  it("dispatches confirmable mark_attribution", async () => {
    markAttributionMock.mockResolvedValue({ applied: 1 });
    const labeled = parseActionProposal({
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
    expect(labeled).not.toBeNull();
    if (!labeled) return;
    const person = "11111111-1111-4111-8111-111111111111";
    const result = await applyConfirmableActionProposal(labeled, person);
    expect(result).toEqual({ applied: 1, kind: "mark_attribution" });
    expect(markAttributionMock).toHaveBeenCalledWith(labeled, person);
  });

  it("passes the current person filter into Confirm Apply", async () => {
    recategorizeMock.mockResolvedValue({ applied: 1 });
    const recategorize = parseActionProposal({
      id: "r1",
      kind: "recategorize",
      title: "Recategorize",
      preview: {
        count: 1,
        from: "Miscellaneous",
        to: "Groceries",
        sampleIds: ["tx-1"],
      },
      applyPath: "/api/budget/transactions",
      payload: { transactionIds: ["tx-1"], category: "Groceries" },
    });
    expect(recategorize).not.toBeNull();
    if (!recategorize) return;
    const person = "11111111-1111-4111-8111-111111111111";
    await applyConfirmableActionProposal(recategorize, person);
    expect(recategorizeMock).toHaveBeenCalledWith(recategorize, person);
  });
});
