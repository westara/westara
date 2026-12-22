"use client";

import { useState } from "react";
import type { BudgetImmerSoView } from "@/components/captain/budget/budget-immer-so-offer";
import {
  immerSoMismatchesClient,
  previewImmerSoClient,
} from "@/lib/captain/budget/budget-immer-so-client";
import { createBudgetRuleClient } from "@/lib/captain/budget/budget-rules-client-shared";
import {
  bumpImmerSoCount,
  immerSoPhase,
  immerSoSuppressed,
  planImmerSoConfirm,
  readImmerSoCount,
  suppressImmerSo,
} from "@/lib/captain/budget/budget-rules-immer-so-shared";

export function useBudgetImmerSo(person: string | null) {
  const [view, setView] = useState<BudgetImmerSoView | null>(null);
  const [busy, setBusy] = useState(false);

  async function afterCategorySave(input: {
    transactionId: string;
    categoryChanged: boolean;
    offline: boolean;
  }): Promise<boolean> {
    if (!input.categoryChanged || input.offline) return false;
    const preview = await previewImmerSoClient(input.transactionId, person);
    if (!preview || typeof window === "undefined") return false;
    if (
      immerSoSuppressed(
        window.localStorage,
        preview.ownerId,
        preview.storageKey,
      )
    ) {
      return false;
    }
    const prior = readImmerSoCount(
      window.localStorage,
      preview.ownerId,
      preview.storageKey,
    );
    bumpImmerSoCount(window.localStorage, preview.ownerId, preview.storageKey);
    setView({
      ...preview,
      phase: immerSoPhase(prior),
      savedCount: null,
      savedRuleId: null,
    });
    return true;
  }

  async function remember(): Promise<void> {
    if (!view || view.savedCount != null || busy) return;
    const plan = planImmerSoConfirm(view);
    setBusy(true);
    try {
      const created = await createBudgetRuleClient(
        {
          payeeContains: plan.payeeContains,
          amountMin: null,
          amountMax: null,
          category: plan.category,
          flow: plan.flow,
          source: plan.source,
        },
        person,
      );
      const count = await immerSoMismatchesClient(
        created.row.id,
        view.ownerId,
        false,
        person,
      );
      setView({ ...view, savedCount: count, savedRuleId: created.row.id });
    } finally {
      setBusy(false);
    }
  }

  function suppress(): void {
    if (!view || typeof window === "undefined") return;
    suppressImmerSo(window.localStorage, view.ownerId, view.storageKey);
    setView(null);
  }

  async function yes(): Promise<number> {
    if (!view?.savedRuleId || view.savedCount == null || busy) return 0;
    setBusy(true);
    try {
      return await immerSoMismatchesClient(
        view.savedRuleId,
        view.ownerId,
        true,
        person,
      );
    } finally {
      setBusy(false);
    }
  }

  return { view, busy, afterCategorySave, remember, suppress, yes };
}
