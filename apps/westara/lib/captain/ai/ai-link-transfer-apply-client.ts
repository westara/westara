/** Confirm → existing `PATCH /api/budget/transactions/[id]` (current person chip). */

import type { ActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import { linkTransferPatchPlan } from "@/lib/captain/ai/ai-link-transfer-apply-shared";
import { patchBudgetTransactionClient } from "@/lib/captain/budget/budget-transactions-client-shared";

export const LINK_TRANSFER_CONFIRM_ONLY_ERROR =
  "Only link_transfer proposals can be confirmed";

export async function applyLinkTransferProposal(
  proposal: ActionProposal,
  person: string | null = "me",
): Promise<{ applied: number }> {
  const plan = linkTransferPatchPlan(proposal, person);
  if (plan.length === 0) {
    throw new Error(LINK_TRANSFER_CONFIRM_ONLY_ERROR);
  }
  let applied = 0;
  for (const step of plan) {
    await patchBudgetTransactionClient(step.id, step.patch, person);
    applied += 1;
  }
  return { applied };
}
