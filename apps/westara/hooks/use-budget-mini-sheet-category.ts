"use client";

import { useMemo, useRef, useState } from "react";

import { untouchedMiniSheetCategory } from "@/components/captain/budget/budget-transaction-mini-sheet-state";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetCustomCategory,
  budgetCategoryOptionsWithCustom,
} from "@/lib/captain/budget/budget-custom-categories-shared";
import type { BudgetPlatformCategoryOverride } from "@/lib/captain/budget/budget-platform-override-shape-shared";

/** The category of the booking form: follows the payee until one is picked. */
export function useBudgetMiniSheetCategory({
  mode,
  initialCategory,
  flow,
  customCategories,
  platformOverrides,
}: {
  mode: "create" | "edit";
  initialCategory: string;
  flow: BudgetFlow;
  customCategories: readonly BudgetCustomCategory[];
  platformOverrides: readonly BudgetPlatformCategoryOverride[];
}) {
  const [category, setCategory] = useState(initialCategory);
  const pickedRef = useRef(mode !== "create");
  const categories = useMemo(
    () =>
      budgetCategoryOptionsWithCustom(
        flow,
        customCategories,
        platformOverrides,
      ),
    [customCategories, flow, platformOverrides],
  );

  function pickCategory(next: string) {
    pickedRef.current = true;
    setCategory(next);
  }

  function followPayee(nextPayee: string) {
    if (pickedRef.current) return;
    setCategory(untouchedMiniSheetCategory(flow, nextPayee, categories));
  }

  function followFlow(nextFlow: BudgetFlow, payee: string) {
    const offered = budgetCategoryOptionsWithCustom(
      nextFlow,
      customCategories,
      platformOverrides,
    );
    if (!pickedRef.current) {
      setCategory(untouchedMiniSheetCategory(nextFlow, payee, offered));
    } else if (!offered.some((option) => option.value === category)) {
      setCategory(offered[0]?.value ?? category);
    }
  }

  return {
    category,
    categories,
    setCategory,
    pickCategory,
    followPayee,
    followFlow,
  };
}
