/** Deterministic adjust_envelope proposal. Compute-first — no invented amounts. */

import {
  ADJUST_ENVELOPE_APPLY_PATH,
  isConfirmableAdjustEnvelopeProposal,
  parseActionProposal,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import type { ActionProposalView } from "@/lib/captain/ai/ai-recategorize-proposal-shared";
import type { BudgetEnvelopeOverspend } from "@/lib/captain/budget/budget-envelope-shared";
import {
  FORECAST_DRIFT_MIN_EXPENSE_PLANNED_EUR,
  FORECAST_DRIFT_MIN_NET_VARIANCE_EUR,
  FORECAST_DRIFT_MIN_NET_VARIANCE_RATIO,
} from "@/lib/captain/budget/budget-forecast-drift-shared";
import { isBudgetTransactionRollupEntry } from "@/lib/captain/budget/budget-rollup-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

/** Same floors as forecast drift — silence unless the overspend is already meaningful. */
export function isMeaningfulEnvelopeOverspend(
  planned: number,
  overBy: number,
): boolean {
  if (planned < FORECAST_DRIFT_MIN_EXPENSE_PLANNED_EUR) return false;
  if (!(overBy > 0) || !Number.isFinite(overBy)) return false;
  return (
    overBy >= FORECAST_DRIFT_MIN_NET_VARIANCE_EUR ||
    overBy / planned >= FORECAST_DRIFT_MIN_NET_VARIANCE_RATIO
  );
}

export function uniquePlannedExpenseEntry(
  rows: readonly BudgetEntryRow[],
  input: { category: string; year: number; month: number },
): BudgetEntryRow | null {
  const matches: BudgetEntryRow[] = [];
  for (const row of rows) {
    if (row.year !== input.year || row.month !== input.month) continue;
    if (row.category !== input.category || row.flow !== "expense") continue;
    if (!(row.planned > 0)) continue;
    if (
      isBudgetTransactionRollupEntry({
        entryKind: row.entryKind,
        recurrence: row.recurrence,
        notes: row.notes,
      })
    ) {
      continue;
    }
    matches.push(row);
  }
  return matches.length === 1 ? (matches[0] ?? null) : null;
}

function proposalId(
  category: string,
  year: number,
  month: number,
  entryId: string,
): string {
  const raw = `ae:${year}-${month}:${category}:${entryId}`;
  if (raw.length <= 64) return raw;
  let hash = 0;
  for (const ch of raw) {
    hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  }
  return `ae:${Math.abs(hash).toString(16)}`.slice(0, 64);
}

/**
 * Raise the actor's envelope to this month's helper actual when overspend
 * is already a clear signal. Proposed amount === snapshot.actual.
 */
export function buildAdjustEnvelopeProposalFromOverspend(input: {
  overspent: readonly BudgetEnvelopeOverspend[];
  rows: readonly BudgetEntryRow[];
  year: number;
  month: number;
}): ActionProposalView | null {
  const candidates: {
    overspend: BudgetEnvelopeOverspend;
    entry: BudgetEntryRow;
  }[] = [];
  for (const overspend of input.overspent) {
    if (!isMeaningfulEnvelopeOverspend(overspend.planned, overspend.overBy)) {
      continue;
    }
    const entry = uniquePlannedExpenseEntry(input.rows, {
      category: overspend.category,
      year: input.year,
      month: input.month,
    });
    if (!entry) continue;
    if (Math.abs(overspend.actual - entry.planned) < 0.005) continue;
    if (overspend.actual <= entry.planned) continue;
    candidates.push({ overspend, entry });
  }
  if (candidates.length === 0) return null;

  let winner = candidates[0];
  if (!winner) return null;
  for (const next of candidates) {
    if (next.overspend.overBy > winner.overspend.overBy) winner = next;
  }

  const proposed = winner.overspend.actual;
  const current = winner.entry.planned;
  const proposal = parseActionProposal({
    id: proposalId(
      winner.overspend.category,
      input.year,
      input.month,
      winner.entry.id,
    ),
    kind: "adjust_envelope",
    title: `Adjust envelope: ${winner.overspend.category}`,
    preview: {
      count: 1,
      from: current.toFixed(2),
      to: proposed.toFixed(2),
      sampleIds: [winner.entry.id],
    },
    applyPath: `${ADJUST_ENVELOPE_APPLY_PATH}/${winner.entry.id}`,
    payload: {
      category: winner.overspend.category,
      amount: proposed,
      year: input.year,
      month: input.month,
    },
  });
  if (!isConfirmableAdjustEnvelopeProposal(proposal)) return null;
  return {
    proposal,
    samples: [
      {
        id: winner.entry.id,
        date: `${input.year}-${String(input.month).padStart(2, "0")}`,
        payee: winner.overspend.category,
        amount: proposed,
      },
    ],
  };
}
