"use client";

import { useEffect } from "react";

import { useOverviewInsights } from "@/hooks/use-overview-insights";
import type { OverviewInsightsPayload } from "@/lib/captain/bridge/overview-insights-payload-shared";
import {
  clearOverviewInsights,
  seedOverviewInsights,
} from "@/lib/captain/bridge/overview-insights-store";

/**
 * Fills the shared store from server props so the header bell (outside the
 * page tree) agrees with the inline lines. Marks active facts as seen once
 * (first_seen_at feeds the inbox "today / yesterday" label).
 */
export function OverviewInsightsSeed({
  payload,
}: {
  payload: OverviewInsightsPayload;
}) {
  const { view, states, markSeen } = useOverviewInsights(payload);
  useEffect(() => {
    seedOverviewInsights(payload);
    return () => clearOverviewInsights(payload);
  }, [payload]);
  const unseen = view.inbox
    .filter((fact) => !states[fact.id]?.firstSeenAt)
    .map((fact) => fact.id)
    .join(",");
  useEffect(() => {
    if (!unseen) return;
    const timer = window.setTimeout(() => markSeen(unseen.split(",")), 400);
    return () => window.clearTimeout(timer);
  }, [unseen, markSeen]);
  return null;
}
