/** Confirm → existing `PATCH /api/budget/entries/[id]` (current person chip). */

import type { ActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import { adjustEnvelopePatchPlan } from "@/lib/captain/ai/ai-adjust-envelope-apply-shared";
import { patchBudgetEntryClient } from "@/lib/captain/budget/budget-entries-client-shared";

export const ADJUST_ENVELOPE_CONFIRM_ONLY_ERROR =
  "Only adjust_envelope proposals can be confirmed";

export async function applyAdjustEnvelopeProposal(
  proposal: ActionProposal,
  person: string | null = "me",
): Promise<{ applied: number }> {
  const plan = adjustEnvelopePatchPlan(proposal, person);
  if (plan.length === 0) {
    throw new Error(ADJUST_ENVELOPE_CONFIRM_ONLY_ERROR);
  }
  const step = plan[0];
  if (!step) {
    throw new Error(ADJUST_ENVELOPE_CONFIRM_ONLY_ERROR);
  }
  await patchBudgetEntryClient(step.id, step.patch, person);
  return { applied: 1 };
}
