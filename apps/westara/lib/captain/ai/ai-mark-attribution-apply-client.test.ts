import { beforeEach, describe, expect, it, vi } from "vitest";

const patchMock = vi.fn();

vi.mock("@/lib/captain/accounts/accounts-client-shared", () => ({
  patchAccountAttributionClient: (...args: unknown[]) => patchMock(...args),
}));

import { parseActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  applyMarkAttributionProposal,
  MARK_ATTRIBUTION_CONFIRM_ONLY_ERROR,
} from "@/lib/captain/ai/ai-mark-attribution-apply-client";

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

describe("applyMarkAttributionProposal", () => {
  beforeEach(() => {
    patchMock.mockReset();
    patchMock.mockResolvedValue({ id: "acc-1", attribution: "joint" });
  });

  it("Confirm calls the existing account PATCH with the label only", async () => {
    expect(attribution).not.toBeNull();
    if (!attribution) return;
    const result = await applyMarkAttributionProposal(attribution);
    expect(result.applied).toBe(1);
    expect(patchMock).toHaveBeenCalledWith("acc-1", "joint", "me");
    const [, label] = patchMock.mock.calls[0] ?? [];
    expect(label).toBe("joint");
    expect(JSON.stringify(patchMock.mock.calls[0])).not.toMatch(
      /user_id|userId/,
    );
  });

  it("passes another person's uuid when the filter is that person", async () => {
    expect(attribution).not.toBeNull();
    if (!attribution) return;
    const person = "11111111-1111-4111-8111-111111111111";
    await applyMarkAttributionProposal(attribution, person);
    expect(patchMock).toHaveBeenCalledWith("acc-1", "joint", person);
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
    await expect(applyMarkAttributionProposal(createRule)).rejects.toThrow(
      MARK_ATTRIBUTION_CONFIRM_ONLY_ERROR,
    );
    expect(patchMock).not.toHaveBeenCalled();
  });
});
