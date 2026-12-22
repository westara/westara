/** Confirm → existing `PATCH /api/budget/transactions/[id]` (current person chip). */

import type { ActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import { recategorizePatchPlan } from "@/lib/captain/ai/ai-recategorize-apply-shared";
import { patchBudgetTransactionClient } from "@/lib/captain/budget/budget-transactions-client-shared";

export const RECATEGORIZE_CONFIRM_ONLY_ERROR =
  "Only recategorize proposals can be confirmed";

export async function applyRecategorizeProposal(
  proposal: ActionProposal,
  person: string | null = "me",
): Promise<{ applied: number }> {
  const plan = recategorizePatchPlan(proposal, person);
  if (plan.length === 0) {
    throw new Error(RECATEGORIZE_CONFIRM_ONLY_ERROR);
  }
  let applied = 0;
  for (const step of plan) {
    await patchBudgetTransactionClient(step.id, step.patch, person);
    applied += 1;
  }
  return { applied };
}
