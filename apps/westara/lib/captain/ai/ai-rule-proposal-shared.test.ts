import { describe, expect, it } from "vitest";

import {
  canShowActionProposalConfirm,
  parseActionProposal,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  actionProposalPreviewModel,
  type RecategorizeCandidateRow,
} from "@/lib/captain/ai/ai-recategorize-proposal-shared";
import {
  buildApplyRuleProposalFromMismatch,
  buildCreateRuleProposalFromLeftovers,
  pickAskWestaraActionProposal,
} from "@/lib/captain/ai/ai-rule-proposal-shared";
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

describe("buildApplyRuleProposalFromMismatch", () => {
  it("emits apply_rule when leftover Actuals uniquely match an existing rule", () => {
    const view = buildApplyRuleProposalFromMismatch({
      rows: [leftover({ id: "tx-1" })],
      rules: [rule({ payeeContains: "REWE", category: "Groceries" })],
    });
    expect(view).not.toBeNull();
    const parsed = parseActionProposal(view?.proposal);
    expect(parsed?.kind).toBe("apply_rule");
    expect(parsed?.payload).toEqual({ ruleId: "rule-1" });
    expect(parsed?.applyPath).toBe("/api/budget/rules/rule-1/apply");
    expect(parsed?.preview).toMatchObject({
      count: 1,
      from: "REWE",
      to: "Groceries",
    });
  });

  it("hides Confirm for a viewer", () => {
    const view = buildApplyRuleProposalFromMismatch({
      rows: [leftover({ id: "tx-1" })],
      rules: [rule({ payeeContains: "REWE", category: "Groceries" })],
    });
    expect(view).not.toBeNull();
    if (!view) return;
    const viewer = actorAiScope("user-viewer", "en", { isReadOnly: true });
    expect(canShowActionProposalConfirm(view.proposal, viewer.isReadOnly)).toBe(
      false,
    );
    expect(actionProposalPreviewModel(view, true).showConfirm).toBe(false);
    expect(actionProposalPreviewModel(view, false).showConfirm).toBe(true);
  });
});

describe("buildCreateRuleProposalFromLeftovers", () => {
  it("emits create_rule for a repeated leftover unique merchant token", () => {
    const view = buildCreateRuleProposalFromLeftovers({
      rows: [
        leftover({ id: "tx-1" }),
        leftover({ id: "tx-2", payee: "REWE FIL. 12" }),
      ],
    });
    expect(view).not.toBeNull();
    const parsed = parseActionProposal(view?.proposal);
    expect(parsed?.kind).toBe("create_rule");
    expect(parsed?.applyPath).toBe("/api/budget/rules");
    expect(parsed?.payload).toMatchObject({ category: "Groceries" });
    if (parsed?.kind !== "create_rule") return;
    expect(parsed.payload.payeeContains.length).toBeGreaterThanOrEqual(2);
    expect(parsed.preview.count).toBe(2);
    expect(view?.samples).toHaveLength(2);
  });

  it("does not emit create_rule for a single leftover match", () => {
    const view = buildCreateRuleProposalFromLeftovers({
      rows: [leftover({ id: "tx-1" })],
    });
    expect(view).toBeNull();
  });

  it("does not emit create_rule when a covering rule already exists", () => {
    const view = buildCreateRuleProposalFromLeftovers({
      rows: [leftover({ id: "tx-1" }), leftover({ id: "tx-2" })],
      rules: [rule({ payeeContains: "REWE", category: "Groceries" })],
    });
    expect(view).toBeNull();
  });
});

describe("pickAskWestaraActionProposal", () => {
  it("prefers apply_rule over recategorize when a rule already matches", () => {
    const view = pickAskWestaraActionProposal({
      rows: [leftover({ id: "tx-1" })],
      rules: [rule({ payeeContains: "REWE", category: "Groceries" })],
    });
    expect(view?.proposal.kind).toBe("apply_rule");
  });

  it("prefers create_rule over recategorize for repeated leftovers", () => {
    const view = pickAskWestaraActionProposal({
      rows: [leftover({ id: "tx-1" }), leftover({ id: "tx-2" })],
    });
    expect(view?.proposal.kind).toBe("create_rule");
  });

  it("does not emit apply_rule or recategorize from a split identity", () => {
    const view = pickAskWestaraActionProposal({
      rows: [leftover({ id: "identity", splitRole: "identity" })],
      rules: [rule({ payeeContains: "REWE", category: "Groceries" })],
    });
    expect(view).toBeNull();
  });

  it("falls back to recategorize for a single leftover unique merchant", () => {
    const view = pickAskWestaraActionProposal({
      rows: [leftover({ id: "tx-1" })],
    });
    expect(view?.proposal.kind).toBe("recategorize");
  });
});
