/** Confirm-first rule plans — existing payee-rule APIs, current person chip. */

import {
  type ActionProposal,
  CREATE_RULE_APPLY_PATH,
  isConfirmableApplyRuleProposal,
  isConfirmableCreateRuleProposal,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export const RULE_PROPOSAL_ACTOR_PERSON = "me" as const;

export type CreateRuleApplyStep = {
  path: string;
  body: { payeeContains: string; category: string };
};

export type ApplyRuleApplyStep = {
  ruleId: string;
  path: string;
};

export function createRuleApplyPlan(
  proposal: ActionProposal | null | undefined,
  person: string | null = RULE_PROPOSAL_ACTOR_PERSON,
): CreateRuleApplyStep | null {
  if (!isConfirmableCreateRuleProposal(proposal)) return null;
  return {
    path: withHouseholdPersonQuery(CREATE_RULE_APPLY_PATH, person),
    body: {
      payeeContains: proposal.payload.payeeContains,
      category: proposal.payload.category,
    },
  };
}

export function applyRuleApplyPlan(
  proposal: ActionProposal | null | undefined,
  person: string | null = RULE_PROPOSAL_ACTOR_PERSON,
): ApplyRuleApplyStep | null {
  if (!isConfirmableApplyRuleProposal(proposal)) return null;
  return {
    ruleId: proposal.payload.ruleId,
    path: withHouseholdPersonQuery(proposal.applyPath, person),
  };
}
