"use client";

import { useQuery } from "@tanstack/react-query";

import {
  BUDGET_PLATFORM_OVERRIDES_QUERY_KEY,
  type BudgetPlatformCategoryOverride,
  normalizeBudgetPlatformOverrides,
} from "@/lib/captain/budget/budget-platform-overrides-shared";

type BudgetPlatformOverridesResponse = {
  ok?: boolean;
  overrides?: BudgetPlatformCategoryOverride[];
  error?: string;
};

async function fetchBudgetPlatformOverrides(): Promise<
  BudgetPlatformCategoryOverride[]
> {
  const res = await fetch("/api/budget/platform-overrides", {
    cache: "no-store",
  });
  const data = (await res
    .json()
    .catch(() => null)) as BudgetPlatformOverridesResponse | null;
  if (!res.ok) {
    throw new Error(data?.error ?? "Failed to load platform category settings");
  }
  return normalizeBudgetPlatformOverrides(data?.overrides ?? []);
}

export function useBudgetPlatformOverrides(enabled = true) {
  const query = useQuery({
    queryKey: BUDGET_PLATFORM_OVERRIDES_QUERY_KEY,
    queryFn: fetchBudgetPlatformOverrides,
    enabled,
    staleTime: 120_000,
  });

  return {
    overrides: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}
