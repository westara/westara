/**
 * Derived state for Übersicht facts (P3). Pure and client-safe so the
 * inline B1 lines and the header bell compute the same view from the same rows.
 *
 * open / moved (legacy) = not hidden → inline B1 line under its number + bell inbox
 * hidden                = hidden_until in future → nowhere
 * inbox                 = every fact that isn't hidden
 */

import type {
  OverviewFact,
  OverviewFactAnchor,
} from "@/lib/captain/ai/overview-insights-shared";
import { NOTICE_HINT_DISMISS_MS } from "@/lib/captain/notices/notices-shared";

/** × hides a fact for 14 days; it only comes back with a new id. */
export const OVERVIEW_FACT_HIDE_MS = NOTICE_HINT_DISMISS_MS;
/** Rows not updated for this long are pruned on the next write. */
export const OVERVIEW_STATE_PRUNE_DAYS = 60;
/** Server actions accept at most this many fact ids per call. */
export const OVERVIEW_STATE_MAX_IDS = 3;

export type OverviewFactState = {
  factId: string;
  firstSeenAt: string | null;
  movedAt: string | null;
  hiddenUntil: string | null;
};

export type OverviewFactStatus = "open" | "moved" | "hidden";

export type OverviewStateMap = Readonly<Record<string, OverviewFactState>>;

export function overviewFactStatus(
  state: OverviewFactState | undefined,
  nowMs: number,
): OverviewFactStatus {
  if (state?.hiddenUntil) {
    const until = Date.parse(state.hiddenUntil);
    if (Number.isFinite(until) && until > nowMs) return "hidden";
  }
  if (state?.movedAt) return "moved";
  return "open";
}

export type OverviewInsightsView = {
  open: OverviewFact[];
  moved: OverviewFact[];
  inbox: OverviewFact[];
  /** Active (non-hidden) fact per anchor (one kind per anchor). */
  lineByAnchor: Partial<Record<OverviewFactAnchor, OverviewFact>>;
};

export function deriveOverviewInsights(
  facts: readonly OverviewFact[],
  states: OverviewStateMap,
  nowMs: number,
): OverviewInsightsView {
  const open: OverviewFact[] = [];
  const moved: OverviewFact[] = [];
  const inbox: OverviewFact[] = [];
  const lineByAnchor: Partial<Record<OverviewFactAnchor, OverviewFact>> = {};
  for (const fact of facts) {
    const status = overviewFactStatus(states[fact.id], nowMs);
    if (status === "hidden") continue;
    inbox.push(fact);
    lineByAnchor[fact.anchor] ??= fact;
    if (status === "moved") {
      moved.push(fact);
    } else {
      open.push(fact);
    }
  }
  return { open, moved, inbox, lineByAnchor };
}

/**
 * First anchor (in page order) that shows a B1 line. When the card is gone,
 * the one full short line renders under this line only (Legal T3).
 */
export function firstLineAnchor(
  view: OverviewInsightsView,
  anchorOrder: readonly OverviewFactAnchor[],
  accept: (fact: OverviewFact) => boolean = () => true,
): OverviewFactAnchor | null {
  for (const anchor of anchorOrder) {
    const fact = view.lineByAnchor[anchor];
    if (fact && accept(fact)) return anchor;
  }
  return null;
}

export type OverviewStateAction =
  | { type: "seen"; factIds: readonly string[]; nowMs: number }
  | { type: "move"; factId: string; nowMs: number }
  | { type: "hide"; factId: string; nowMs: number };

function emptyState(factId: string): OverviewFactState {
  return { factId, firstSeenAt: null, movedAt: null, hiddenUntil: null };
}

/** Optimistic client update; mirrors the server actions. */
export function applyOverviewStateAction(
  states: OverviewStateMap,
  action: OverviewStateAction,
): OverviewStateMap {
  const next: Record<string, OverviewFactState> = { ...states };
  const iso = new Date(action.nowMs).toISOString();
  if (action.type === "seen") {
    for (const id of action.factIds) {
      const current = next[id] ?? emptyState(id);
      if (current.firstSeenAt) continue;
      next[id] = { ...current, firstSeenAt: iso };
    }
    return next;
  }
  const current = next[action.factId] ?? emptyState(action.factId);
  const firstSeenAt = current.firstSeenAt ?? iso;
  if (action.type === "move") {
    next[action.factId] = {
      ...current,
      firstSeenAt,
      movedAt: current.movedAt ?? iso,
    };
    return next;
  }
  next[action.factId] = {
    ...current,
    firstSeenAt,
    hiddenUntil: new Date(action.nowMs + OVERVIEW_FACT_HIDE_MS).toISOString(),
  };
  return next;
}

export function overviewStateMapFromRows(
  rows: readonly OverviewFactState[],
): OverviewStateMap {
  const map: Record<string, OverviewFactState> = {};
  for (const row of rows) map[row.factId] = row;
  return map;
}
