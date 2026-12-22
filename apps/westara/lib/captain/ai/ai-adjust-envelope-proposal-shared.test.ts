import { describe, expect, it } from "vitest";

import {
  canShowActionProposalConfirm,
  parseActionProposal,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  buildAdjustEnvelopeProposalFromOverspend,
  isMeaningfulEnvelopeOverspend,
} from "@/lib/captain/ai/ai-adjust-envelope-proposal-shared";
import { actionProposalPreviewModel } from "@/lib/captain/ai/ai-recategorize-proposal-shared";
import { actorAiScope } from "@/lib/captain/ai/ai-scope-shared";
import { computeBudgetEnvelopeSnapshot } from "@/lib/captain/budget/budget-envelope-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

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

describe("isMeaningfulEnvelopeOverspend", () => {
  it("stays silent under the existing drift floors", () => {
    expect(isMeaningfulEnvelopeOverspend(80, 40)).toBe(false);
    expect(isMeaningfulEnvelopeOverspend(200, 5)).toBe(false);
  });

  it("accepts a helper-sized overspend", () => {
    expect(isMeaningfulEnvelopeOverspend(200, 80)).toBe(true);
  });
});

describe("buildAdjustEnvelopeProposalFromOverspend", () => {
  it("proposes the helper actual (planned + overBy) for a unique envelope", () => {
    const rows = [
      entry({ id: "plan-1", planned: 200 }),
      entry({
        id: "actual-1",
        planned: 0,
        actual: 280,
        notes: "Auto-rollup from transactions",
        recurrence: "" as BudgetEntryRow["recurrence"],
      }),
    ];
    const snapshot = computeBudgetEnvelopeSnapshot(0, rows, 2026, 8);
    expect(snapshot.overspent[0]?.actual).toBe(280);
    expect(snapshot.overspent[0]?.overBy).toBe(80);

    const view = buildAdjustEnvelopeProposalFromOverspend({
      overspent: snapshot.overspent,
      rows,
      year: 2026,
      month: 8,
    });
    expect(view).not.toBeNull();
    const parsed = parseActionProposal(view?.proposal);
    expect(parsed?.kind).toBe("adjust_envelope");
    if (parsed?.kind !== "adjust_envelope") return;
    expect(parsed.payload).toEqual({
      category: "Groceries",
      amount: 280,
      year: 2026,
      month: 8,
    });
    expect(parsed.payload.amount).toBe(snapshot.overspent[0]?.actual);
    expect(parsed?.applyPath).toBe("/api/budget/entries/plan-1");
    expect(parsed?.preview).toMatchObject({
      from: "200.00",
      to: "280.00",
    });
    if (!view) return;
    const preview = actionProposalPreviewModel(view, false);
    expect(preview.from).toBe("200.00");
    expect(preview.to).toBe("280.00");
    expect(preview.showConfirm).toBe(true);
  });

  it("hides Confirm for a viewer", () => {
    const rows = [entry({ id: "plan-1", planned: 200, actual: 280 })];
    const snapshot = computeBudgetEnvelopeSnapshot(0, rows, 2026, 8);
    const view = buildAdjustEnvelopeProposalFromOverspend({
      overspent: snapshot.overspent,
      rows,
      year: 2026,
      month: 8,
    });
    expect(view).not.toBeNull();
    if (!view) return;
    const viewer = actorAiScope("user-viewer", "en", { isReadOnly: true });
    expect(canShowActionProposalConfirm(view.proposal, viewer.isReadOnly)).toBe(
      false,
    );
  });

  it("stays silent when overspend is weak or the planned line is ambiguous", () => {
    const weak = [entry({ id: "plan-1", planned: 200, actual: 205 })];
    expect(
      buildAdjustEnvelopeProposalFromOverspend({
        overspent: computeBudgetEnvelopeSnapshot(0, weak, 2026, 8).overspent,
        rows: weak,
        year: 2026,
        month: 8,
      }),
    ).toBeNull();

    const twoPlans = [
      entry({ id: "plan-a", planned: 200, actual: 280 }),
      entry({ id: "plan-b", planned: 50, actual: 0, category: "Groceries" }),
    ];
    expect(
      buildAdjustEnvelopeProposalFromOverspend({
        overspent: computeBudgetEnvelopeSnapshot(0, twoPlans, 2026, 8)
          .overspent,
        rows: twoPlans,
        year: 2026,
        month: 8,
      }),
    ).toBeNull();
  });
});
