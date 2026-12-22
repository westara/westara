/** Confirm-first prepare_export plan — existing GDPR JSON export, actor session. */

import {
  type ActionProposal,
  isConfirmablePrepareExportProposal,
  PREPARE_EXPORT_APPLY_PATH,
} from "@/lib/captain/ai/ai-action-proposal-shared";

export type PrepareExportApplyStep = {
  method: "GET";
  path: string;
};

export function prepareExportApplyPlan(
  proposal: ActionProposal | null | undefined,
): PrepareExportApplyStep | null {
  if (!isConfirmablePrepareExportProposal(proposal)) return null;
  return { method: "GET", path: PREPARE_EXPORT_APPLY_PATH };
}
