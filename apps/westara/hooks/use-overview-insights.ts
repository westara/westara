"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";

import {
  deriveOverviewInsights,
  type OverviewInsightsView,
  type OverviewStateMap,
  overviewStateMapFromRows,
} from "@/lib/captain/ai/overview-insights-state-shared";
import type { OverviewInsightsPayload } from "@/lib/captain/bridge/overview-insights-payload-shared";
import {
  applyOverviewInsightsLocal,
  readOverviewInsights,
  readOverviewInsightsServer,
  restoreOverviewInsightsStates,
  samePayload,
  seedOverviewInsights,
  subscribeOverviewInsights,
} from "@/lib/captain/bridge/overview-insights-store";

export type OverviewInsightsHook = {
  payload: OverviewInsightsPayload | null;
  states: OverviewStateMap;
  view: OverviewInsightsView;
  move: (factId: string) => void;
  hide: (factId: string) => void;
  markSeen: (factIds: readonly string[]) => void;
};

const EMPTY_VIEW: OverviewInsightsView = {
  open: [],
  moved: [],
  inbox: [],
  lineByAnchor: {},
};

async function postOverviewState(body: {
  action: "seen" | "move" | "hide";
  scopeKey: string;
  factIds: string[];
}): Promise<boolean> {
  try {
    const res = await fetch("/api/bridge/overview-insights", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Card, B1 lines and bell read the same store. `seed` (page props) covers SSR
 * and the first client render before `OverviewInsightsSeed` fills the store.
 * × is optimistic; a failed write rolls back quietly.
 */
export function useOverviewInsights(
  seed?: OverviewInsightsPayload | null,
): OverviewInsightsHook {
  const snapshot = useSyncExternalStore(
    subscribeOverviewInsights,
    readOverviewInsights,
    readOverviewInsightsServer,
  );
  const useSeed = !!seed && !samePayload(snapshot.payload, seed);
  const payload = useSeed ? (seed ?? null) : snapshot.payload;
  const seedStates = useMemo(
    () => (seed ? overviewStateMapFromRows(seed.states) : {}),
    [seed],
  );
  const states = useSeed ? seedStates : snapshot.states;
  const view = useMemo(
    () =>
      payload
        ? deriveOverviewInsights(
            payload.facts,
            states,
            // Server render time keeps SSR and hydration identical; hides are
            // 14 days long, so a few minutes of drift never matter.
            payload.nowMs,
          )
        : EMPTY_VIEW,
    [payload, states],
  );

  const run = useCallback(
    (action: "move" | "hide", factId: string) => {
      // The page seed effect fills the store after paint. A click in that
      // gap used to no-op and leave the fact on the card.
      if (seed) seedOverviewInsights(seed);
      const active = readOverviewInsights().payload ?? seed ?? null;
      if (!active) return;
      const scopeKey = active.scopeKey;
      const previous = applyOverviewInsightsLocal({
        type: action,
        factId,
        nowMs: Math.max(Date.now(), active.nowMs),
      });
      void postOverviewState({ action, scopeKey, factIds: [factId] }).then(
        (ok) => {
          if (!ok) restoreOverviewInsightsStates(scopeKey, previous);
        },
      );
    },
    [seed],
  );

  const markSeen = useCallback((factIds: readonly string[]) => {
    const active = readOverviewInsights().payload;
    if (!active || factIds.length === 0) return;
    applyOverviewInsightsLocal({
      type: "seen",
      factIds,
      nowMs: Math.max(Date.now(), active.nowMs),
    });
    void postOverviewState({
      action: "seen",
      scopeKey: active.scopeKey,
      factIds: [...factIds].slice(0, 3),
    });
  }, []);

  return {
    payload,
    states,
    view,
    move: useCallback((id: string) => run("move", id), [run]),
    hide: useCallback((id: string) => run("hide", id), [run]),
    markSeen,
  };
}
