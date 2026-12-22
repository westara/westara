/** Confirm → existing `PATCH /api/settings/accounts/[id]` (attribution label only). */

import { patchAccountAttributionClient } from "@/lib/captain/accounts/accounts-client-shared";
import type { ActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import { markAttributionPatchPlan } from "@/lib/captain/ai/ai-mark-attribution-apply-shared";

export const MARK_ATTRIBUTION_CONFIRM_ONLY_ERROR =
  "Only mark_attribution proposals can be confirmed";

export async function applyMarkAttributionProposal(
  proposal: ActionProposal,
  person: string | null = "me",
): Promise<{ applied: number }> {
  const plan = markAttributionPatchPlan(proposal, person);
  if (!plan) {
    throw new Error(MARK_ATTRIBUTION_CONFIRM_ONLY_ERROR);
  }
  await patchAccountAttributionClient(plan.id, plan.patch.attribution, person);
  return { applied: 1 };
}
