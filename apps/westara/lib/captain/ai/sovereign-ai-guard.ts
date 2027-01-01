import { jsonApiError } from "@/lib/api/map-api-error";
import { aiChatJsonError } from "@/lib/captain/ai/ai-chat-api-errors";

export const SOVEREIGN_AI_DISABLED_CODE = "AI_DISABLED_SELF_HOSTED";

export const SOVEREIGN_AI_DISABLED_MESSAGE =
  "Built-in AI is turned off on self-hosted installs. Connect your own AI client via MCP instead.";

export function sovereignAiDisabledJson(requestId: string) {
  return jsonApiError(
    {
      error: SOVEREIGN_AI_DISABLED_MESSAGE,
      code: SOVEREIGN_AI_DISABLED_CODE,
      requestId,
    },
    403,
  );
}

export function sovereignAiDisabledChatResponse(requestId: string) {
  return aiChatJsonError(SOVEREIGN_AI_DISABLED_MESSAGE, 403, requestId);
}
