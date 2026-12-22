"use client";

import { useEffect, useEffectEvent, useRef } from "react";

import { reconcileBudgetActualsClient } from "@/lib/captain/budget/budget-reconcile-actuals-client-shared";

type UseDeferredBudgetReconcileOptions = {
  year: number;
  month?: number;
  onReconciled: () => Promise<void>;
};

/** Deferred rollup repair — re-runs when year/month changes; stale runs are ignored. */
export function useDeferredBudgetReconcile({
  year,
  month,
  onReconciled,
}: UseDeferredBudgetReconcileOptions) {
  const generationRef = useRef(0);
  const onReconciledEvent = useEffectEvent(onReconciled);

  useEffect(() => {
    const generation = ++generationRef.current;
    void (async () => {
      try {
        const { changed } = await reconcileBudgetActualsClient(year, month);
        if (generation !== generationRef.current) return;
        // Nothing moved: the server-rendered numbers are current.
        if (changed === 0) return;
        await onReconciledEvent();
      } catch {
        // Non-fatal — SSR rows still render; user can refresh manually.
      }
    })();
  }, [year, month]);
}
