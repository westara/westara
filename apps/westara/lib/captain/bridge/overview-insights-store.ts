/**
 * One client store for the Übersicht facts (P3 §5), shared by the card, the
 * B1 lines and the bell in the header (which lives outside the page tree).
 *
 * The page seeds it from server props (`seedOverviewInsights`); components
 * inside the page also pass the payload as `seed` so SSR renders the right
 * thing before the store is filled. Never written on the server.
 */

import type { OverviewStateAction } from "@/lib/captain/ai/overview-insights-state-shared";
import {
  applyOverviewStateAction,
  type OverviewStateMap,
  overviewStateMapFromRows,
} from "@/lib/captain/ai/overview-insights-state-shared";
import type { OverviewInsightsPayload } from "@/lib/captain/bridge/overview-insights-payload-shared";

export type OverviewInsightsStoreSnapshot = {
  payload: OverviewInsightsPayload | null;
  states: OverviewStateMap;
};

const EMPTY: OverviewInsightsStoreSnapshot = { payload: null, states: {} };

let current: OverviewInsightsStoreSnapshot = EMPTY;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function subscribeOverviewInsights(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function readOverviewInsights(): OverviewInsightsStoreSnapshot {
  return current;
}

export function readOverviewInsightsServer(): OverviewInsightsStoreSnapshot {
  return EMPTY;
}

export function samePayload(
  a: OverviewInsightsPayload | null,
  b: OverviewInsightsPayload | null,
): boolean {
  if (!a || !b) return a === b;
  return a.scopeKey === b.scopeKey && a.fingerprint === b.fingerprint;
}

/** Fill from server props. Keeps local (optimistic) state for the same facts. */
export function seedOverviewInsights(payload: OverviewInsightsPayload): void {
  if (typeof window === "undefined") return;
  if (samePayload(current.payload, payload)) {
    if (current.payload !== payload) {
      current = { payload, states: current.states };
      emit();
    }
    return;
  }
  current = { payload, states: overviewStateMapFromRows(payload.states) };
  emit();
}

export function clearOverviewInsights(payload?: OverviewInsightsPayload): void {
  if (typeof window === "undefined") return;
  if (payload && !samePayload(current.payload, payload)) return;
  if (current === EMPTY) return;
  current = EMPTY;
  emit();
}

/** Apply an action locally; returns the previous states for rollback. */
export function applyOverviewInsightsLocal(
  action: OverviewStateAction,
): OverviewStateMap {
  const previous = current.states;
  current = {
    payload: current.payload,
    states: applyOverviewStateAction(previous, action),
  };
  emit();
  return previous;
}

export function restoreOverviewInsightsStates(
  scopeKey: string,
  states: OverviewStateMap,
): void {
  if (current.payload?.scopeKey !== scopeKey) return;
  current = { payload: current.payload, states };
  emit();
}

/** Test-only reset. */
export function resetOverviewInsightsStoreForTests(): void {
  current = EMPTY;
  listeners.clear();
}
