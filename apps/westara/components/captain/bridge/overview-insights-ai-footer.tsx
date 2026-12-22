"use client";

import { AiCompactNote } from "@/components/captain/intelligence/ai-generated-label";
import { useOverviewInsights } from "@/hooks/use-overview-insights";
import type { OverviewInsightsPayload } from "@/lib/captain/bridge/overview-insights-payload-shared";
import { overviewShowsPhrasedAi } from "@/lib/captain/bridge/overview-insights-phrased-visible-shared";

/** Legal L-47: one compact AI footer on Übersicht when any phrased line is visible. */
export function OverviewInsightsAiFooter({
  payload,
}: {
  payload: OverviewInsightsPayload;
}) {
  const { view } = useOverviewInsights(payload);
  if (!overviewShowsPhrasedAi(payload, view)) return null;
  return (
    <div
      className="overview-insights-ai-footer-wrap"
      data-slot="overview-insights-ai-footer"
    >
      <AiCompactNote className="overview-insights-ai-footer" />
    </div>
  );
}
