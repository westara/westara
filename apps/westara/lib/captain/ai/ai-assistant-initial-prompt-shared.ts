/**
 * When to auto-send `initialPrompt` vs prefill vs wait for xAI status.
 */

import { resolveGrokConnectionPath } from "@/lib/captain/integrations/grok-connection-path-shared";
import type { XaiIntegrationStatus } from "@/lib/captain/integrations/xai-integration-shared";

export type InitialPromptSendDecision =
  | "skip"
  | "wait_for_status"
  | "prefill_only"
  | "prefill_disclosure"
  | "send"
  | "send_demo";

export function resolveInitialPromptSendDecision(input: {
  planLocked: boolean;
  demoMode: boolean;
  hasDraft: boolean;
  promptText: string | null;
  xaiStatus: XaiIntegrationStatus | null;
  /** First-use Ask disclosure acknowledged (localStorage). */
  disclosureAcked: boolean;
  /** xAI status fetch finished (success or failure). */
  xaiStatusFetchSettled: boolean;
  /** Nonce for this pending Explain / follow-up prompt. */
  promptNonce: number;
  /** Last nonce that already triggered send or terminal prefill. */
  lastSentPromptNonce: number;
}): InitialPromptSendDecision {
  if (input.planLocked || input.hasDraft) return "skip";
  const text = input.promptText?.trim();
  if (!text) return "skip";
  if (
    input.promptNonce > 0 &&
    input.lastSentPromptNonce === input.promptNonce
  ) {
    return "skip";
  }

  if (!input.disclosureAcked) return "prefill_disclosure";

  if (input.demoMode) return "send_demo";

  if (input.xaiStatus === null) {
    return input.xaiStatusFetchSettled ? "prefill_only" : "wait_for_status";
  }

  if (!resolveGrokConnectionPath(input.xaiStatus).live) {
    return "prefill_only";
  }

  return "send";
}
