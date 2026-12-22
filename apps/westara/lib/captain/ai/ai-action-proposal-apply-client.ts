/** Confirm-first Phase C Apply dispatcher — existing mutation paths only. */

import {
  type ActionProposal,
  isConfirmableAdjustEnvelopeProposal,
  isConfirmableApplyRuleProposal,
  isConfirmableCreateRuleProposal,
  isConfirmableLinkTransferProposal,
  isConfirmableMarkAttributionProposal,
  isConfirmablePrepareExportProposal,
  isConfirmableRecategorizeProposal,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import { applyAdjustEnvelopeProposal } from "@/lib/captain/ai/ai-adjust-envelope-apply-client";
import { applyLinkTransferProposal } from "@/lib/captain/ai/ai-link-transfer-apply-client";
import { applyMarkAttributionProposal } from "@/lib/captain/ai/ai-mark-attribution-apply-client";
import { applyPrepareExportProposal } from "@/lib/captain/ai/ai-prepare-export-apply-client";
import { applyRecategorizeProposal } from "@/lib/captain/ai/ai-recategorize-apply-client";
import {
  applyApplyRuleProposal,
  applyCreateRuleProposal,
} from "@/lib/captain/ai/ai-rule-apply-client";

export const PHASE_C_CONFIRM_ONLY_ERROR =
  "Only recategorize, create_rule, apply_rule, link_transfer, adjust_envelope, prepare_export, and mark_attribution proposals can be confirmed";

export async function applyConfirmableActionProposal(
  proposal: ActionProposal,
  person: string | null = "me",
): Promise<{ applied: number; kind: ActionProposal["kind"] }> {
  if (isConfirmableRecategorizeProposal(proposal)) {
    const result = await applyRecategorizeProposal(proposal, person);
    return { applied: result.applied, kind: "recategorize" };
  }
  if (isConfirmableCreateRuleProposal(proposal)) {
    const result = await applyCreateRuleProposal(proposal, person);
    return { applied: result.applied, kind: "create_rule" };
  }
  if (isConfirmableApplyRuleProposal(proposal)) {
    const result = await applyApplyRuleProposal(proposal, person);
    return { applied: result.applied, kind: "apply_rule" };
  }
  if (isConfirmableLinkTransferProposal(proposal)) {
    const result = await applyLinkTransferProposal(proposal, person);
    return { applied: result.applied, kind: "link_transfer" };
  }
  if (isConfirmableAdjustEnvelopeProposal(proposal)) {
    const result = await applyAdjustEnvelopeProposal(proposal, person);
    return { applied: result.applied, kind: "adjust_envelope" };
  }
  if (isConfirmablePrepareExportProposal(proposal)) {
    const result = await applyPrepareExportProposal(proposal);
    return { applied: result.applied, kind: "prepare_export" };
  }
  if (isConfirmableMarkAttributionProposal(proposal)) {
    const result = await applyMarkAttributionProposal(proposal, person);
    return { applied: result.applied, kind: "mark_attribution" };
  }
  throw new Error(PHASE_C_CONFIRM_ONLY_ERROR);
}
