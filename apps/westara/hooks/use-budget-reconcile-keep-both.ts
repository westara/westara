"use client";

import { useSyncExternalStore } from "react";
import {
  getBudgetReconcileKeepBothClientSnapshot,
  getBudgetReconcileKeepBothServerSnapshot,
  subscribeBudgetReconcileKeepBothKeys,
} from "@/lib/captain/budget/budget-reconcile-keep-both-shared";

/** localStorage keep-both lookalikes — Actuals whisper + Duplikate prüfen. */
export function useBudgetReconcileKeepBothKeys(): ReadonlySet<string> {
  return useSyncExternalStore(
    subscribeBudgetReconcileKeepBothKeys,
    getBudgetReconcileKeepBothClientSnapshot,
    getBudgetReconcileKeepBothServerSnapshot,
  );
}
