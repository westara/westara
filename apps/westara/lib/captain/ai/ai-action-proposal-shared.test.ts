import { describe, expect, it } from "vitest";

import {
  ACTION_PROPOSAL_KINDS,
  canShowActionProposalConfirm,
  canShowRecategorizeConfirm,
  isConfirmableActionProposal,
  isConfirmableRecategorizeProposal,
  parseActionProposal,
} from "@/lib/captain/ai/ai-action-proposal-shared";

const preview = {
  count: 2,
  from: "Fees",
  to: "Groceries",
  sampleIds: ["tx-1", "tx-2"],
};

describe("actionProposalSchema", () => {
  it("accepts all seven kinds", () => {
    const samples = {
      recategorize: {
        kind: "recategorize",
        payload: { transactionIds: ["tx-1"], category: "Groceries" },
        applyPath: "/api/budget/transactions",
      },
      create_rule: {
        kind: "create_rule",
        payload: { payeeContains: "REWE", category: "Groceries" },
        applyPath: "/api/budget/rules",
      },
      apply_rule: {
        kind: "apply_rule",
        payload: { ruleId: "rule-1" },
        applyPath: "/api/budget/rules/rule-1/apply",
      },
      adjust_envelope: {
        kind: "adjust_envelope",
        payload: { category: "Groceries", amount: 200, year: 2026, month: 8 },
        applyPath: "/api/budget/entries",
      },
      mark_attribution: {
        kind: "mark_attribution",
        payload: { accountId: "acc-1", attribution: "mine" },
        applyPath: "/api/settings/accounts",
      },
      link_transfer: {
        kind: "link_transfer",
        payload: { fromId: "tx-a", toId: "tx-b" },
        applyPath: "/api/budget/transactions",
      },
      prepare_export: {
        kind: "prepare_export",
        payload: { kind: "json" },
        applyPath: "/api/settings/export",
      },
    } as const;

    expect(ACTION_PROPOSAL_KINDS).toHaveLength(7);
    for (const kind of ACTION_PROPOSAL_KINDS) {
      const parsed = parseActionProposal({
        id: `p-${kind}`,
        title: kind,
        preview,
        ...samples[kind],
      });
      expect(parsed?.kind).toBe(kind);
    }
  });

  it("only Phase C own-rows kinds with existing paths are confirmable", () => {
    const recategorize = parseActionProposal({
      id: "p-recat",
      title: "Recategorize",
      preview,
      kind: "recategorize",
      payload: { transactionIds: ["tx-1"], category: "Groceries" },
      applyPath: "/api/budget/transactions",
    });
    expect(isConfirmableRecategorizeProposal(recategorize)).toBe(true);
    expect(canShowRecategorizeConfirm(recategorize, false)).toBe(true);
    expect(canShowRecategorizeConfirm(recategorize, true)).toBe(false);

    const createRule = parseActionProposal({
      id: "p-rule",
      title: "Rule",
      preview,
      kind: "create_rule",
      payload: { payeeContains: "REWE", category: "Groceries" },
      applyPath: "/api/budget/rules",
    });
    expect(isConfirmableActionProposal(createRule)).toBe(true);
    expect(canShowActionProposalConfirm(createRule, false)).toBe(true);
    expect(canShowActionProposalConfirm(createRule, true)).toBe(false);
    expect(canShowRecategorizeConfirm(createRule, false)).toBe(false);

    const applyRule = parseActionProposal({
      id: "p-apply",
      title: "Apply",
      preview,
      kind: "apply_rule",
      payload: { ruleId: "rule-1" },
      applyPath: "/api/budget/rules/rule-1/apply",
    });
    expect(isConfirmableActionProposal(applyRule)).toBe(true);
    expect(canShowActionProposalConfirm(applyRule, false)).toBe(true);
    expect(canShowActionProposalConfirm(applyRule, true)).toBe(false);

    const linkTransfer = parseActionProposal({
      id: "p-link",
      title: "Link",
      preview,
      kind: "link_transfer",
      payload: { fromId: "tx-a", toId: "tx-b" },
      applyPath: "/api/budget/transactions",
    });
    expect(isConfirmableActionProposal(linkTransfer)).toBe(true);
    expect(canShowActionProposalConfirm(linkTransfer, false)).toBe(true);
    expect(canShowActionProposalConfirm(linkTransfer, true)).toBe(false);

    const envelope = parseActionProposal({
      id: "p-env",
      title: "Envelope",
      preview,
      kind: "adjust_envelope",
      payload: { category: "Groceries", amount: 200, year: 2026, month: 8 },
      applyPath: "/api/budget/entries/entry-1",
    });
    expect(isConfirmableActionProposal(envelope)).toBe(true);
    expect(canShowActionProposalConfirm(envelope, false)).toBe(true);
    expect(canShowActionProposalConfirm(envelope, true)).toBe(false);

    const prepareExport = parseActionProposal({
      id: "p-export",
      title: "Export",
      preview,
      kind: "prepare_export",
      payload: { kind: "json" },
      applyPath: "/api/settings/export",
    });
    expect(isConfirmableActionProposal(prepareExport)).toBe(true);
    expect(canShowActionProposalConfirm(prepareExport, false)).toBe(true);
    expect(canShowActionProposalConfirm(prepareExport, true)).toBe(false);

    const attributionBare = parseActionProposal({
      id: "p-attr",
      title: "Attribution",
      preview,
      kind: "mark_attribution",
      payload: { accountId: "acc-1", attribution: "mine" },
      applyPath: "/api/settings/accounts",
    });
    expect(isConfirmableActionProposal(attributionBare)).toBe(false);

    const attribution = parseActionProposal({
      id: "p-attr-ok",
      title: "Attribution",
      preview,
      kind: "mark_attribution",
      payload: { accountId: "acc-1", attribution: "mine" },
      applyPath: "/api/settings/accounts/acc-1",
    });
    expect(isConfirmableActionProposal(attribution)).toBe(true);
    expect(canShowActionProposalConfirm(attribution, false)).toBe(true);
    expect(canShowActionProposalConfirm(attribution, true)).toBe(false);
  });

  it("rejects Apply-like extra write fields and bad paths", () => {
    expect(
      parseActionProposal({
        id: "p1",
        kind: "recategorize",
        title: "Recategorize",
        preview,
        applyPath: "https://evil.example/api",
        payload: { transactionIds: ["tx-1"], category: "Groceries" },
      }),
    ).toBeNull();
  });
});
