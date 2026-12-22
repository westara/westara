import { describe, expect, it } from "vitest";

import {
  canShowActionProposalConfirm,
  parseActionProposal,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import { buildLinkTransferProposalFromRows } from "@/lib/captain/ai/ai-link-transfer-proposal-shared";
import type { RecategorizeCandidateRow } from "@/lib/captain/ai/ai-recategorize-proposal-shared";
import { actionProposalPreviewModel } from "@/lib/captain/ai/ai-recategorize-proposal-shared";
import { pickAskWestaraActionProposal } from "@/lib/captain/ai/ai-rule-proposal-shared";
import { actorAiScope } from "@/lib/captain/ai/ai-scope-shared";

function leg(
  partial: Partial<RecategorizeCandidateRow> & {
    id: string;
    flow: RecategorizeCandidateRow["flow"];
  },
): RecategorizeCandidateRow {
  return {
    date: "2026-08-03",
    payee: "VISA Kartenabrechnung",
    amount: 120,
    category: "Account transfer",
    accountId: partial.flow === "expense" ? "acc-giro" : "acc-card",
    transferPairId: null,
    ...partial,
  };
}

describe("buildLinkTransferProposalFromRows", () => {
  it("emits a Zod-valid pair for a unique unmatched transfer", () => {
    const view = buildLinkTransferProposalFromRows({
      rows: [
        leg({ id: "tx-out", flow: "expense" }),
        leg({
          id: "tx-in",
          flow: "income",
          payee: "Kartenabrechnung Sparkasse",
        }),
      ],
    });
    expect(view).not.toBeNull();
    const parsed = parseActionProposal(view?.proposal);
    expect(parsed?.kind).toBe("link_transfer");
    expect(parsed?.payload).toEqual({ fromId: "tx-out", toId: "tx-in" });
    expect(parsed?.applyPath).toBe("/api/budget/transactions");
    expect(parsed?.preview.count).toBe(2);
    expect(parsed?.preview.sampleIds).toEqual(["tx-out", "tx-in"]);
    expect(view?.samples).toHaveLength(2);
    if (!view) return;
    const preview = actionProposalPreviewModel(view, false);
    expect(preview.showConfirm).toBe(true);
    expect(preview.samples.map((sample) => sample.id)).toEqual([
      "tx-out",
      "tx-in",
    ]);
  });

  it("hides Confirm for a viewer", () => {
    const view = buildLinkTransferProposalFromRows({
      rows: [
        leg({ id: "tx-out", flow: "expense" }),
        leg({ id: "tx-in", flow: "income" }),
      ],
    });
    expect(view).not.toBeNull();
    if (!view) return;
    const viewer = actorAiScope("user-viewer", "en", { isReadOnly: true });
    expect(canShowActionProposalConfirm(view.proposal, viewer.isReadOnly)).toBe(
      false,
    );
    expect(actionProposalPreviewModel(view, true).showConfirm).toBe(false);
  });

  it("skips already-linked legs, same account, amount mismatch, and far dates", () => {
    expect(
      buildLinkTransferProposalFromRows({
        rows: [
          leg({ id: "tx-out", flow: "expense", transferPairId: "pair-1" }),
          leg({ id: "tx-in", flow: "income" }),
        ],
      }),
    ).toBeNull();
    expect(
      buildLinkTransferProposalFromRows({
        rows: [
          leg({ id: "tx-out", flow: "expense", accountId: "acc-same" }),
          leg({ id: "tx-in", flow: "income", accountId: "acc-same" }),
        ],
      }),
    ).toBeNull();
    expect(
      buildLinkTransferProposalFromRows({
        rows: [
          leg({ id: "tx-out", flow: "expense", amount: 120 }),
          leg({ id: "tx-in", flow: "income", amount: 80 }),
        ],
      }),
    ).toBeNull();
    expect(
      buildLinkTransferProposalFromRows({
        rows: [
          leg({ id: "tx-out", flow: "expense", date: "2026-08-01" }),
          leg({ id: "tx-in", flow: "income", date: "2026-08-10" }),
        ],
      }),
    ).toBeNull();
  });

  it("stays silent when the match is ambiguous", () => {
    const view = buildLinkTransferProposalFromRows({
      rows: [
        leg({ id: "tx-out", flow: "expense" }),
        leg({ id: "tx-in-a", flow: "income", accountId: "acc-card" }),
        leg({ id: "tx-in-b", flow: "income", accountId: "acc-save" }),
      ],
    });
    expect(view).toBeNull();
  });

  it("does not pair grocery spend with a coincidental income", () => {
    const view = buildLinkTransferProposalFromRows({
      rows: [
        {
          id: "tx-out",
          date: "2026-08-03",
          payee: "REWE SAGT DANKE",
          amount: 120,
          category: "Groceries",
          flow: "expense",
          accountId: "acc-giro",
          transferPairId: null,
        },
        {
          id: "tx-in",
          date: "2026-08-03",
          payee: "Salary",
          amount: 120,
          category: "Salary — Full-time",
          flow: "income",
          accountId: "acc-pay",
          transferPairId: null,
        },
      ],
    });
    expect(view).toBeNull();
  });
});

describe("pickAskWestaraActionProposal", () => {
  it("prefers link_transfer over recategorize for a unique transfer pair", () => {
    const view = pickAskWestaraActionProposal({
      rows: [
        leg({ id: "tx-out", flow: "expense" }),
        leg({
          id: "tx-in",
          flow: "income",
          payee: "Kartenabrechnung Sparkasse",
        }),
      ],
    });
    expect(view?.proposal.kind).toBe("link_transfer");
  });
});
