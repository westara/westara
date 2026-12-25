"use client";

import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef } from "react";

import {
  BUDGET_PLATFORM_OVERRIDES_QUERY_KEY,
  type BudgetPlatformCategoryOverride,
  normalizeBudgetPlatformOverrides,
} from "@/lib/captain/budget/budget-platform-overrides-shared";

type BudgetPlatformOverridesHydratorProps = {
  overrides: BudgetPlatformCategoryOverride[];
  children: ReactNode;
};

/** Seeds React Query from server-fetched platform category overrides. */
export function BudgetPlatformOverridesHydrator({
  overrides,
  children,
}: BudgetPlatformOverridesHydratorProps) {
  const queryClient = useQueryClient();
  const seededRef = useRef<BudgetPlatformCategoryOverride[] | null>(null);

  useEffect(() => {
    if (seededRef.current === overrides) return;
    seededRef.current = overrides;
    queryClient.setQueryData(
      BUDGET_PLATFORM_OVERRIDES_QUERY_KEY,
      normalizeBudgetPlatformOverrides(overrides),
    );
  }, [overrides, queryClient]);

  return children;
}
