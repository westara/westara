/** Confirm → existing `GET /api/settings/export` (actor session, no ledger write). */

import type { ActionProposal } from "@/lib/captain/ai/ai-action-proposal-shared";
import { prepareExportApplyPlan } from "@/lib/captain/ai/ai-prepare-export-apply-shared";
import {
  fetchCaptainDataExportBlob,
  triggerCaptainBlobDownload,
} from "@/lib/captain/profile/data-export-client";

export const PREPARE_EXPORT_CONFIRM_ONLY_ERROR =
  "Only prepare_export proposals can be confirmed";

export async function applyPrepareExportProposal(
  proposal: ActionProposal,
): Promise<{ applied: number }> {
  const plan = prepareExportApplyPlan(proposal);
  if (!plan) {
    throw new Error(PREPARE_EXPORT_CONFIRM_ONLY_ERROR);
  }
  const { blob, filename } = await fetchCaptainDataExportBlob();
  triggerCaptainBlobDownload(blob, filename);
  return { applied: 1 };
}
