/** Confirm-first mark_attribution plan — existing account PATCH, label only. */

import {
  type ActionProposal,
  isConfirmableMarkAttributionProposal,
  markAttributionPathForId,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export const MARK_ATTRIBUTION_ACTOR_PERSON = "me" as const;

export type MarkAttributionPatchStep = {
  id: string;
  path: string;
  /** Label only. Never includes user_id. */
  patch: { attribution: "mine" | "joint" | "partner" };
};

export function markAttributionPatchPlan(
  proposal: ActionProposal | null | undefined,
  person: string | null = MARK_ATTRIBUTION_ACTOR_PERSON,
): MarkAttributionPatchStep | null {
  if (!isConfirmableMarkAttributionProposal(proposal)) return null;
  const id = proposal.payload.accountId.trim();
  if (!id) return null;
  return {
    id,
    path: withHouseholdPersonQuery(markAttributionPathForId(id), person),
    patch: { attribution: proposal.payload.attribution },
  };
}
