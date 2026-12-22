import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type {
  AiInsightsResult,
  CaptainOpenInsightsDetail,
} from "@/lib/captain/ai/ai-insights-shared";

export async function fetchCaptainAiInsights(
  detail: CaptainOpenInsightsDetail,
  forceRefresh = false,
): Promise<AiInsightsResult> {
  const data = await captainFetchJson<{ insights: AiInsightsResult }>(
    "/api/ai/insights",
    {
      method: "POST",
      body: JSON.stringify({
        scope: detail.scope,
        year: detail.year,
        month: detail.month,
        forceRefresh,
        focusCategory: detail.focusCategory ?? undefined,
      }),
    },
  );
  return data.insights;
}
