/** Confirm-first recategorize plan — existing Actuals PATCH, current ledger person. */

import {
  type ActionProposal,
  isConfirmableRecategorizeProposal,
  RECATEGORIZE_APPLY_PATH,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import { isAskProtectedPlaceholderLabel } from "@/lib/captain/ai/ask-art9-category-mask-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

/** Default when the chip is Me. Admin/owner on a person filter pass that uuid. */
export const RECATEGORIZE_ACTOR_PERSON = "me" as const;

export type RecategorizePatchStep = {
  id: string;
  path: string;
  patch: { category: string };
};

/**
 * Plan Confirm against the existing transaction PATCH route.
 * Empty when the proposal is not a confirmable recategorize.
 */
export function recategorizePatchPlan(
  proposal: ActionProposal | null | undefined,
  person: string | null = RECATEGORIZE_ACTOR_PERSON,
): RecategorizePatchStep[] {
  if (!isConfirmableRecategorizeProposal(proposal)) return [];
  if (isAskProtectedPlaceholderLabel(proposal.payload.category)) return [];
  const steps: RecategorizePatchStep[] = [];
  for (const id of proposal.payload.transactionIds) {
    steps.push({
      id,
      path: withHouseholdPersonQuery(
        `${RECATEGORIZE_APPLY_PATH}/${id}`,
        person,
      ),
      patch: { category: proposal.payload.category },
    });
  }
  return steps;
}
