import type { OverviewInsightsView } from "@/lib/captain/ai/overview-insights-state-shared";
import type { OverviewInsightsPayload } from "@/lib/captain/bridge/overview-insights-payload-shared";

/** True when Übersicht shows any phrased (model) insight in its inline lines. */
export function overviewShowsPhrasedAi(
  payload: OverviewInsightsPayload,
  view: OverviewInsightsView,
): boolean {
  for (const anchor of payload.anchorOrder) {
    const fact = view.lineByAnchor[anchor];
    if (fact && payload.display[fact.id]?.phrased) return true;
  }
  return false;
}
