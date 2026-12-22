/**
 * Open Ask from an Explain KPI context — user-initiated, auto-send when live.
 */

import { resolveAiChatContextFromExplain } from "@/lib/captain/ai/ai-chat-context-shared";
import { toExplainKpiToolInput } from "@/lib/captain/ai/explain-ask-context-shared";
import { buildExplainAskPrefill } from "@/lib/captain/ai/explain-ask-prefill-shared";
import type { ExplainMyNumbersContext } from "@/lib/captain/ai/explain-my-numbers-prompts-shared";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import type { CaptainOpenAiDetail } from "@/lib/captain/integrations/xai-integration-shared";

export function buildExplainKpiAskOpenDetail(input: {
  context: ExplainMyNumbersContext;
  copy: FamilyWealthCopy;
  formatLocale: string;
  currency: string;
  /** Entitlements `ai_chat` — when false, open Ask locked without sending. */
  hasAiChatFeature: boolean;
}): CaptainOpenAiDetail {
  const question = buildExplainAskPrefill(
    input.context,
    input.copy,
    input.formatLocale,
    input.currency,
  );
  const context = resolveAiChatContextFromExplain(input.context);

  const explainContext = toExplainKpiToolInput(input.context, input.currency);

  if (!input.hasAiChatFeature) {
    return { context, surface: "ask", explainContext };
  }

  return {
    context,
    surface: "ask",
    initialPrompt: question,
    explainContext,
  };
}
