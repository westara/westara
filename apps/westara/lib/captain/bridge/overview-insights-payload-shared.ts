/**
 * What the Übersicht page hands to the client for the "Neu für dich" card,
 * the B1 lines and the bell (P3). Ids, numbers already formatted, and
 * timestamps only — no payees or raw rows. The allocation fact also carries
 * its position display name for the template; that name is not sent to the model.
 */

import type {
  OverviewFact,
  OverviewFactAnchor,
} from "@/lib/captain/ai/overview-insights-shared";
import type { OverviewFactState } from "@/lib/captain/ai/overview-insights-state-shared";

export type OverviewInsightDisplay = {
  /** Formatted number in the base currency / one-decimal percent. */
  number: string;
  /** Localized built-in label, or a custom label that passed Art. 9. */
  category?: string;
  /** Second category on the week-spend fact. */
  category2?: string;
  /** Signed category euro change versus the prior week. */
  move?: string;
  move2?: string;
  /** Allocation fact: legend name of the largest position. Template only. */
  positionName?: string;
  month?: string;
  /** Validated model sentence; absent → template. */
  phrased?: string;
};

export type OverviewInsightsPayload = {
  scopeKey: string;
  facts: OverviewFact[];
  states: OverviewFactState[];
  display: Record<string, OverviewInsightDisplay>;
  /** Hash of fact ids + locale; feedback fingerprint (no PII). */
  fingerprint: string;
  /** `dd.MM.` of the newest booking in the view, or null. */
  freshness: string | null;
  /** Anchors in DOM order (for the single T3 short line). */
  anchorOrder: OverviewFactAnchor[];
  timeZone: string;
  /** Server clock at render; keeps SSR and hydration on the same "now". */
  nowMs: number;
};

export function overviewInsightsHasFacts(
  payload: OverviewInsightsPayload | null | undefined,
): payload is OverviewInsightsPayload {
  return !!payload && payload.facts.length > 0;
}

/** Newest `YYYY-MM-DD…` date among rows, or null. */
export function newestOverviewDate(
  dates: readonly (string | null | undefined)[],
): string | null {
  let best: string | null = null;
  for (const date of dates) {
    if (!date || !/^\d{4}-\d{2}-\d{2}/.test(date)) continue;
    const day = date.slice(0, 10);
    if (!best || day > best) best = day;
  }
  return best;
}
