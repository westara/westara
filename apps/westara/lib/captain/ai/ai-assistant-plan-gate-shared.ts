/**
 * Client-safe plan gate for the AI assistant sheet.
 * Live chat requires `ai_chat`; demo mode previews offline without a plan.
 */

export function isAiChatPlanLocked(input: {
  /** From entitlements (`useHasFeature("ai_chat")`). Sovereign / non-SaaS open. */
  hasAiChatFeature: boolean;
  /** Offline demo replies — do not block compose. */
  demoMode: boolean;
}): boolean {
  if (input.demoMode) return false;
  return !input.hasAiChatFeature;
}

/** UI flags derived from the plan gate — unit-testable without mounting the sheet. */
export type AiAssistantGateUi = {
  planLocked: boolean;
  /** Live send + suggested-prompt buttons. */
  allowSend: boolean;
  /** Auto-fire initialPrompt / Explain follow-ups. */
  allowAutoPrompt: boolean;
  /** Message form (textarea + send). Hidden when locked. */
  showComposer: boolean;
  /** Suggested prompts are clickable (vs decorative examples). */
  promptsInteractive: boolean;
  /** Clear history stays available while locked when there is a transcript. */
  allowClear: boolean;
};

export function resolveAiAssistantGateUi(input: {
  hasAiChatFeature: boolean;
  demoMode: boolean;
  hasMessages?: boolean;
  isBusy?: boolean;
}): AiAssistantGateUi {
  const planLocked = isAiChatPlanLocked(input);
  const isBusy = input.isBusy === true;
  const hasMessages = input.hasMessages === true;

  return {
    planLocked,
    allowSend: !planLocked && !isBusy,
    allowAutoPrompt: !planLocked,
    showComposer: !planLocked,
    promptsInteractive: !planLocked,
    allowClear: hasMessages && !isBusy,
  };
}
