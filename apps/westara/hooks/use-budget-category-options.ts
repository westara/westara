"use client";

import { useMemo } from "react";

import { useBudgetCustomCategories } from "@/hooks/use-budget-custom-categories";
import { useBudgetPlatformOverrides } from "@/hooks/use-budget-platform-overrides";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import { budgetCategoryOptionsWithCustom } from "@/lib/captain/budget/budget-custom-categories-shared";

/** Built-in (with platform overrides) + household custom labels for pickers. */
export function useBudgetCategoryOptions(flow: BudgetFlow) {
  const { categories: customCategories } = useBudgetCustomCategories();
  const { overrides: platformOverrides } = useBudgetPlatformOverrides();

  return useMemo(
    () =>
      budgetCategoryOptionsWithCustom(
        flow,
        customCategories,
        platformOverrides,
      ),
    [flow, customCategories, platformOverrides],
  );
}
