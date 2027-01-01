"use client";

import { AiCompactNote } from "@/components/captain/intelligence/ai-generated-label";
import { NoBuiltInAiHint } from "@/components/captain/intelligence/no-built-in-ai-notice";
import { useNoBuiltInAiSource } from "@/hooks/use-no-built-in-ai-source";
import { useOverviewInsights } from "@/hooks/use-overview-insights";
import type { OverviewInsightsPayload } from "@/lib/captain/bridge/overview-insights-payload-shared";
import { overviewShowsPhrasedAi } from "@/lib/captain/bridge/overview-insights-phrased-visible-shared";

/**
 * Legal L-47: one compact AI footer on Übersicht when any phrased line is visible.
 * Card 363901386: when insights are shown in plain wording without built-in AI,
 * render the subtle inline hint instead.
 */
export function OverviewInsightsAiFooter({
  payload,
}: {
  payload: OverviewInsightsPayload;
}) {
  const { view } = useOverviewInsights(payload);
  const noAiSource = useNoBuiltInAiSource();
  if (overviewShowsPhrasedAi(payload, view)) {
    return (
      <div
        className="overview-insights-ai-footer-wrap"
        data-slot="overview-insights-ai-footer"
      >
        <AiCompactNote className="overview-insights-ai-footer" />
      </div>
    );
  }
  const hasVisiblePlainFact = payload.anchorOrder.some((anchor) =>
    Boolean(view.lineByAnchor[anchor]),
  );
  if (!noAiSource || !hasVisiblePlainFact) return null;
  return (
    <div
      className="overview-insights-ai-footer-wrap"
      data-slot="overview-insights-ai-footer"
    >
      <NoBuiltInAiHint source={noAiSource} spot="new_for_you" show />
    </div>
  );
}
