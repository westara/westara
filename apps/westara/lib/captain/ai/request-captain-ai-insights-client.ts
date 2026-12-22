import { aiInsightScopeToChatContext } from "@/lib/captain/ai/ai-chat-context-shared";
import type { CaptainOpenInsightsDetail } from "@/lib/captain/ai/ai-insights-shared";
import { requestCaptainAiAssistant } from "@/lib/captain/integrations/xai-integration-shared";

export function requestCaptainAiInsights(
  detail: CaptainOpenInsightsDetail,
): void {
  if (typeof window === "undefined") return;
  requestCaptainAiAssistant({
    surface: "recap",
    insightsRequest: detail,
    context: aiInsightScopeToChatContext(
      detail.scope,
      detail.year,
      detail.month,
    ),
  });
}
