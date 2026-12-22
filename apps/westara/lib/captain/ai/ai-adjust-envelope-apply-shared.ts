/** Confirm-first adjust_envelope plan — existing budget entry PATCH, current person chip. */

import {
  type ActionProposal,
  ADJUST_ENVELOPE_APPLY_PATH,
  isConfirmableAdjustEnvelopeProposal,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import { isAskProtectedPlaceholderLabel } from "@/lib/captain/ai/ask-art9-category-mask-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export const ADJUST_ENVELOPE_ACTOR_PERSON = "me" as const;

export type AdjustEnvelopePatchStep = {
  id: string;
  path: string;
  patch: { planned: number };
};

function entryIdFromProposal(
  proposal: Extract<ActionProposal, { kind: "adjust_envelope" }>,
): string | null {
  const prefix = `${ADJUST_ENVELOPE_APPLY_PATH}/`;
  if (proposal.applyPath.startsWith(prefix)) {
    const rest = proposal.applyPath.slice(prefix.length);
    if (rest && !rest.includes("/")) return rest;
  }
  return proposal.preview.sampleIds[0] ?? null;
}

export function adjustEnvelopePatchPlan(
  proposal: ActionProposal | null | undefined,
  person: string | null = ADJUST_ENVELOPE_ACTOR_PERSON,
): AdjustEnvelopePatchStep[] {
  if (!isConfirmableAdjustEnvelopeProposal(proposal)) return [];
  if (isAskProtectedPlaceholderLabel(proposal.payload.category)) return [];
  const id = entryIdFromProposal(proposal);
  if (!id) return [];
  if (
    !Number.isFinite(proposal.payload.amount) ||
    proposal.payload.amount < 0
  ) {
    return [];
  }
  return [
    {
      id,
      path: withHouseholdPersonQuery(
        `${ADJUST_ENVELOPE_APPLY_PATH}/${id}`,
        person,
      ),
      patch: { planned: proposal.payload.amount },
    },
  ];
}
