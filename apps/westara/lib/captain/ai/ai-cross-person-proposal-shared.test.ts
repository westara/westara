import { describe, expect, it } from "vitest";

import {
  canShowActionProposalConfirm,
  isConfirmableActionProposal,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import { buildAdjustEnvelopeProposalFromOverspend } from "@/lib/captain/ai/ai-adjust-envelope-proposal-shared";
import { buildLinkTransferProposalFromRows } from "@/lib/captain/ai/ai-link-transfer-proposal-shared";
import { buildMarkAttributionProposalFromIntent } from "@/lib/captain/ai/ai-mark-attribution-proposal-shared";
import { recategorizePatchPlan } from "@/lib/captain/ai/ai-recategorize-apply-shared";
import type { RecategorizeCandidateRow } from "@/lib/captain/ai/ai-recategorize-proposal-shared";
import { pickAskWestaraActionProposal } from "@/lib/captain/ai/ai-rule-proposal-shared";
import {
  canConfirmAiProposalUnderFilter,
  canEmitAiWriteProposals,
  householdAiScope,
  ledgerProposalIfAllowed,
} from "@/lib/captain/ai/ai-scope-shared";
import { computeBudgetEnvelopeSnapshot } from "@/lib/captain/budget/budget-envelope-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

const OWNER = "user-owner";
const MEMBER = "user-member";
const MEMBERS = [OWNER, MEMBER];
const PERSON = "11111111-1111-4111-8111-111111111111";

const ownerOnMember = householdAiScope({
  actorUserId: OWNER,
  memberUserIds: MEMBERS,
  filter: { kind: "person", userId: MEMBER },
  role: "owner",
});

const adminOnMember = householdAiScope({
  actorUserId: OWNER,
  memberUserIds: MEMBERS,
  filter: { kind: "person", userId: MEMBER },
  role: "admin",
});

const memberOnOwner = householdAiScope({
  actorUserId: MEMBER,
  memberUserIds: MEMBERS,
  filter: { kind: "person", userId: OWNER },
  role: "member",
});

const ownerOnAll = householdAiScope({
  actorUserId: OWNER,
  memberUserIds: MEMBERS,
  filter: { kind: "all" },
  role: "owner",
});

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

function entry(
  partial: Partial<BudgetEntryRow> & { id: string; planned: number },
): BudgetEntryRow {
  return {
    year: 2026,
    month: 8,
    category: "Groceries",
    flow: "expense",
    entryKind: "variable",
    recurrence: "monthly",
    actual: 0,
    variance: 0,
    notes: null,
    ...partial,
  };
}

describe("cross-person proposal emission", () => {
  it("lets owner and admin emit ledger proposals when the chip is that person", () => {
    expect(canEmitAiWriteProposals(ownerOnMember)).toBe(true);
    expect(canEmitAiWriteProposals(adminOnMember)).toBe(true);
    expect(
      canConfirmAiProposalUnderFilter({
        isReadOnly: false,
        actorRole: "owner",
        actorUserId: OWNER,
        filter: { kind: "person", userId: MEMBER },
      }),
    ).toBe(true);
    expect(
      canConfirmAiProposalUnderFilter({
        isReadOnly: false,
        actorRole: "admin",
        actorUserId: OWNER,
        filter: { kind: "person", userId: MEMBER },
      }),
    ).toBe(true);
  });

  it("does not emit for a member viewing another person, or on All", () => {
    expect(canEmitAiWriteProposals(memberOnOwner)).toBe(false);
    expect(canEmitAiWriteProposals(ownerOnAll)).toBe(false);
    expect(
      ledgerProposalIfAllowed(memberOnOwner, () =>
        pickAskWestaraActionProposal({ rows: [leftover({ id: "tx-1" })] }),
      ),
    ).toBeNull();
    expect(
      ledgerProposalIfAllowed(ownerOnAll, () =>
        pickAskWestaraActionProposal({ rows: [leftover({ id: "tx-1" })] }),
      ),
    ).toBeNull();
  });

  it("emits recategorize / create_rule / apply_rule / link_transfer from that person's leftover rows", () => {
    const recategorize = ledgerProposalIfAllowed(ownerOnMember, () =>
      pickAskWestaraActionProposal({ rows: [leftover({ id: "tx-1" })] }),
    );
    expect(recategorize?.proposal.kind).toBe("recategorize");
    expect(isConfirmableActionProposal(recategorize?.proposal)).toBe(true);

    const createRule = ledgerProposalIfAllowed(adminOnMember, () =>
      pickAskWestaraActionProposal({
        rows: [leftover({ id: "tx-1" }), leftover({ id: "tx-2" })],
      }),
    );
    expect(createRule?.proposal.kind).toBe("create_rule");

    const applyRule = ledgerProposalIfAllowed(ownerOnMember, () =>
      pickAskWestaraActionProposal({
        rows: [leftover({ id: "tx-1" })],
        rules: [rule({ payeeContains: "REWE", category: "Groceries" })],
      }),
    );
    expect(applyRule?.proposal.kind).toBe("apply_rule");

    const link = ledgerProposalIfAllowed(ownerOnMember, () =>
      buildLinkTransferProposalFromRows({
        rows: [
          leftover({
            id: "tx-out",
            flow: "expense",
            amount: 120,
            category: "Account transfer",
            accountId: "acc-giro",
            payee: "VISA Kartenabrechnung",
          }),
          leftover({
            id: "tx-in",
            flow: "income",
            amount: 120,
            category: "Account transfer",
            accountId: "acc-card",
            payee: "Kartenabrechnung Sparkasse",
          }),
        ],
      }),
    );
    expect(link?.proposal.kind).toBe("link_transfer");
  });

  it("emits adjust_envelope from that person's overspend helper", () => {
    const rows = [
      entry({ id: "plan-1", planned: 200, userId: MEMBER }),
      entry({
        id: "actual-1",
        planned: 0,
        actual: 280,
        userId: MEMBER,
        notes: "Auto-rollup from transactions",
        recurrence: "" as BudgetEntryRow["recurrence"],
      }),
    ];
    const snapshot = computeBudgetEnvelopeSnapshot(0, rows, 2026, 8);
    const view = ledgerProposalIfAllowed(ownerOnMember, () =>
      buildAdjustEnvelopeProposalFromOverspend({
        overspent: snapshot.overspent,
        rows,
        year: 2026,
        month: 8,
      }),
    );
    expect(view?.proposal.kind).toBe("adjust_envelope");
    expect(
      ledgerProposalIfAllowed(ownerOnAll, () =>
        buildAdjustEnvelopeProposalFromOverspend({
          overspent: snapshot.overspent,
          rows,
          year: 2026,
          month: 8,
        }),
      ),
    ).toBeNull();
  });

  it("emits mark_attribution for that person's account; never writes user_id", () => {
    const view = ledgerProposalIfAllowed(ownerOnMember, () =>
      buildMarkAttributionProposalFromIntent({
        text: "Mark Giro as joint",
        accounts: [{ id: "acc-giro", name: "Giro", attribution: "unassigned" }],
      }),
    );
    expect(view?.proposal.kind).toBe("mark_attribution");
    expect(JSON.stringify(view?.proposal.payload)).not.toMatch(
      /user_id|userId/,
    );
    expect(
      ledgerProposalIfAllowed(memberOnOwner, () =>
        buildMarkAttributionProposalFromIntent({
          text: "Mark Giro as joint",
          accounts: [
            { id: "acc-giro", name: "Giro", attribution: "unassigned" },
          ],
        }),
      ),
    ).toBeNull();
  });

  it("Apply still uses the person chip; viewer never sees Confirm", () => {
    const view = ledgerProposalIfAllowed(ownerOnMember, () =>
      pickAskWestaraActionProposal({ rows: [leftover({ id: "tx-1" })] }),
    );
    expect(view).not.toBeNull();
    if (!view) return;
    expect(canShowActionProposalConfirm(view.proposal, false)).toBe(true);
    expect(canShowActionProposalConfirm(view.proposal, true)).toBe(false);
    const plan = recategorizePatchPlan(view.proposal, PERSON);
    expect(plan[0]?.path).toContain(`person=${PERSON}`);
    expect(JSON.stringify(plan)).not.toMatch(/user_id|userId/);
  });
});
