/** Confirm-first link_transfer plan — existing Actuals PATCH, current person chip. */

import {
  type ActionProposal,
  isConfirmableLinkTransferProposal,
  RECATEGORIZE_APPLY_PATH,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export const LINK_TRANSFER_ACTOR_PERSON = "me" as const;

export type LinkTransferPatchStep = {
  id: string;
  path: string;
  patch: { category: string; flow: "expense" | "income" };
};

export function linkTransferPatchPlan(
  proposal: ActionProposal | null | undefined,
  person: string | null = LINK_TRANSFER_ACTOR_PERSON,
): LinkTransferPatchStep[] {
  if (!isConfirmableLinkTransferProposal(proposal)) return [];
  const fromId = proposal.payload.fromId;
  const toId = proposal.payload.toId;
  if (!fromId || !toId || fromId === toId) return [];
  return [
    {
      id: fromId,
      path: withHouseholdPersonQuery(
        `${RECATEGORIZE_APPLY_PATH}/${fromId}`,
        person,
      ),
      patch: { category: BUDGET_ACCOUNT_TRANSFER_CATEGORY, flow: "expense" },
    },
    {
      id: toId,
      path: withHouseholdPersonQuery(
        `${RECATEGORIZE_APPLY_PATH}/${toId}`,
        person,
      ),
      patch: { category: BUDGET_ACCOUNT_TRANSFER_CATEGORY, flow: "income" },
    },
  ];
}
