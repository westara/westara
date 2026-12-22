/** Confirm → existing payee-rule create / apply (current person chip). */

import type { ActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  applyRuleApplyPlan,
  createRuleApplyPlan,
  RULE_PROPOSAL_ACTOR_PERSON,
} from "@/lib/captain/ai/ai-rule-apply-shared";
import {
  applyBudgetRuleToPastClient,
  createBudgetRuleClient,
} from "@/lib/captain/budget/budget-rules-client-shared";

export const RULE_PROPOSAL_CONFIRM_ONLY_ERROR =
  "Only create_rule and apply_rule proposals can be confirmed";

export async function applyCreateRuleProposal(
  proposal: ActionProposal,
  person: string | null = RULE_PROPOSAL_ACTOR_PERSON,
  options?: { onConflict?: "use_existing" | "update_existing" },
): Promise<{ applied: number }> {
  const plan = createRuleApplyPlan(proposal, person);
  if (!plan) {
    throw new Error(RULE_PROPOSAL_CONFIRM_ONLY_ERROR);
  }
  await createBudgetRuleClient(
    {
      ...plan.body,
      source: "ai_ask",
      ...(options?.onConflict ? { onConflict: options.onConflict } : {}),
    },
    person,
  );
  return { applied: 1 };
}

export async function applyApplyRuleProposal(
  proposal: ActionProposal,
  person: string | null = RULE_PROPOSAL_ACTOR_PERSON,
): Promise<{ applied: number }> {
  const plan = applyRuleApplyPlan(proposal, person);
  if (!plan) {
    throw new Error(RULE_PROPOSAL_CONFIRM_ONLY_ERROR);
  }
  const result = await applyBudgetRuleToPastClient(plan.ruleId, {
    person,
  });
  return { applied: result.updated };
}
