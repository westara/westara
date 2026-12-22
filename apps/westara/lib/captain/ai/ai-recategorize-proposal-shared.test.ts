import { describe, expect, it } from "vitest";

import {
  canShowRecategorizeConfirm,
  parseActionProposal,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  buildRecategorizeProposalFromMismatch,
  findRecategorizeProposalInUnknown,
  latestRecategorizeProposalFromMessages,
  type RecategorizeCandidateRow,
  recategorizePreviewModel,
} from "@/lib/captain/ai/ai-recategorize-proposal-shared";
import { actorAiScope } from "@/lib/captain/ai/ai-scope-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";

function leftover(
  partial: Partial<RecategorizeCandidateRow> & { id: string },
): RecategorizeCandidateRow {
  return {
    date: "2026-08-03",
    payee: "REWE SAGT DANKE",
    amount: 12.4,
    category: "Miscellaneous",
    flow: "expense",
    ...partial,
  };
}

function rule(
  partial: Partial<BudgetRuleRow> & { payeeContains: string; category: string },
): BudgetRuleRow {
  return {
    id: "rule-1",
    amountMin: null,
    amountMax: null,
    flow: "expense",
    priority: 100,
    lastAppliedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    ...partial,
  };
}

describe("buildRecategorizeProposalFromMismatch", () => {
  it("emits a Zod-valid recategorize proposal for leftover unique merchant matches", () => {
    const view = buildRecategorizeProposalFromMismatch({
      rows: [
        leftover({ id: "tx-1" }),
        leftover({ id: "tx-2", payee: "REWE FIL. 12" }),
      ],
    });
    expect(view).not.toBeNull();
    const parsed = parseActionProposal(view?.proposal);
    expect(parsed?.kind).toBe("recategorize");
    expect(parsed?.payload).toEqual({
      transactionIds: ["tx-1", "tx-2"],
      category: "Groceries",
    });
    expect(parsed?.applyPath).toBe("/api/budget/transactions");
    expect(parsed?.preview).toMatchObject({
      count: 2,
      from: "Miscellaneous",
      to: "Groceries",
    });
    expect(view?.samples.map((sample) => sample.id)).toEqual(["tx-1", "tx-2"]);
  });

  it("does not recategorize a split identity leftover category", () => {
    const view = buildRecategorizeProposalFromMismatch({
      rows: [leftover({ id: "identity", splitRole: "identity" })],
    });
    expect(view).toBeNull();
  });

  it("leaves leftover rows that already match a rule to apply_rule", () => {
    const view = buildRecategorizeProposalFromMismatch({
      rows: [leftover({ id: "tx-1", payee: "REWE SAGT DANKE" })],
      rules: [rule({ payeeContains: "REWE", category: "Groceries" })],
    });
    expect(view).toBeNull();
  });

  it("does not overwrite unique local matches that are already categorized", () => {
    const view = buildRecategorizeProposalFromMismatch({
      rows: [
        leftover({
          id: "tx-1",
          category: "Groceries",
          payee: "REWE SAGT DANKE",
        }),
      ],
    });
    expect(view).toBeNull();
  });

  it("skips leftover rows with no unique target", () => {
    const view = buildRecategorizeProposalFromMismatch({
      rows: [
        leftover({
          id: "tx-1",
          payee: "UNKNOWN COUNTERPARTY XYZ",
        }),
      ],
    });
    expect(view).toBeNull();
  });
});

describe("recategorize preview + Confirm visibility", () => {
  it("renders title, count, from → to, and sample ids", () => {
    const view = buildRecategorizeProposalFromMismatch({
      rows: [leftover({ id: "tx-1" }), leftover({ id: "tx-2" })],
    });
    expect(view).not.toBeNull();
    if (!view) return;
    const preview = recategorizePreviewModel(view, false);
    expect(preview.title).toContain("Groceries");
    expect(preview.count).toBe(2);
    expect(preview.from).toBe("Miscellaneous");
    expect(preview.to).toBe("Groceries");
    expect(preview.sampleIds).toEqual(["tx-1", "tx-2"]);
    expect(preview.samples).toHaveLength(2);
    expect(preview.showConfirm).toBe(true);
  });

  it("hides Confirm for a viewer / isReadOnly AiScope", () => {
    const view = buildRecategorizeProposalFromMismatch({
      rows: [leftover({ id: "tx-1" })],
    });
    expect(view).not.toBeNull();
    if (!view) return;
    const viewer = actorAiScope("user-viewer", "en", { isReadOnly: true });
    expect(viewer.memberUserIds).toEqual(["user-viewer"]);
    expect(canShowRecategorizeConfirm(view.proposal, viewer.isReadOnly)).toBe(
      false,
    );
    expect(recategorizePreviewModel(view, viewer.isReadOnly).showConfirm).toBe(
      false,
    );
  });

  it("does not let other ActionProposal kinds confirm", () => {
    const createRule = parseActionProposal({
      id: "p-rule",
      kind: "create_rule",
      title: "Rule",
      preview: { count: 1, sampleIds: ["r1"] },
      applyPath: "/api/budget/rules",
      payload: { payeeContains: "REWE", category: "Groceries" },
    });
    expect(createRule?.kind).toBe("create_rule");
    expect(canShowRecategorizeConfirm(createRule, false)).toBe(false);
  });
});

describe("extract recategorize proposal from query_actuals tool result", () => {
  it("reads the proposal nested on a catalog tool output", () => {
    const view = buildRecategorizeProposalFromMismatch({
      rows: [leftover({ id: "tx-9" })],
    });
    expect(view).not.toBeNull();
    const found = findRecategorizeProposalInUnknown({
      ok: true,
      tool: "query_actuals",
      output: {
        year: 2026,
        month: 8,
        truncated: false,
        total: 1,
        rows: [],
        proposal: view?.proposal,
        samples: view?.samples,
      },
    });
    expect(found?.proposal.payload.transactionIds).toEqual(["tx-9"]);
  });

  it("reads the latest tool part on Ask messages", () => {
    const view = buildRecategorizeProposalFromMismatch({
      rows: [leftover({ id: "tx-4" })],
    });
    const latest = latestRecategorizeProposalFromMessages([
      {
        parts: [
          {
            type: "tool-query_actuals",
            output: {
              ok: true,
              tool: "query_actuals",
              output: { proposal: view?.proposal, samples: view?.samples },
            },
          },
        ],
      },
    ]);
    expect(latest?.proposal.kind).toBe("recategorize");
    expect(latest?.proposal.payload.transactionIds).toEqual(["tx-4"]);
  });
});
