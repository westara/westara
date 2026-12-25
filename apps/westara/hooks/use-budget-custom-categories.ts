"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import {
  BUDGET_CUSTOM_CATEGORIES_QUERY_KEY,
  type BudgetCustomCategory,
  type BudgetCustomCategoryInsertDefaults,
  type BudgetCustomCategoryRename,
  budgetCustomCategoriesQueryKey,
  budgetCustomCategoryToInsert,
  clearLegacyCustomBudgetCategoryStorage,
  customCategoryKey,
  findBudgetCustomCategory,
  legacyLocalCustomCategoriesToRows,
  normalizeBudgetCustomCategories,
  planBudgetCustomCategoryUpdate,
  readLegacyCustomBudgetCategoryLabels,
  resolveBudgetCategoryPalette,
} from "@/lib/captain/budget/budget-custom-categories-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

type BudgetCustomCategoriesResponse = {
  ok?: boolean;
  categories?: BudgetCustomCategory[];
  error?: string;
};

type BudgetCustomCategoriesPatchBody = {
  categories: BudgetCustomCategory[];
  rename?: BudgetCustomCategoryRename;
};

async function fetchBudgetCustomCategories(): Promise<BudgetCustomCategory[]> {
  const data = await captainFetchJson<BudgetCustomCategoriesResponse>(
    withHouseholdPersonQuery("/api/settings/budget/categories"),
    { cache: "no-store" },
  );
  return normalizeBudgetCustomCategories(data.categories ?? []);
}

async function patchBudgetCustomCategories(
  body: BudgetCustomCategoriesPatchBody,
): Promise<BudgetCustomCategory[]> {
  const data = await captainFetchJson<BudgetCustomCategoriesResponse>(
    withHouseholdPersonQuery("/api/settings/budget/categories"),
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
  );
  return normalizeBudgetCustomCategories(data.categories ?? body.categories);
}

export function useBudgetCustomCategories(enabled = true) {
  const queryClient = useQueryClient();
  const migrationStarted = useRef(false);

  const queryKey = budgetCustomCategoriesQueryKey();
  const keyState = queryClient.getQueryState(queryKey);
  const rootState = queryClient.getQueryState(
    BUDGET_CUSTOM_CATEGORIES_QUERY_KEY,
  );
  const prefetched =
    queryClient.getQueryData<BudgetCustomCategory[]>(queryKey) ??
    queryClient.getQueryData<BudgetCustomCategory[]>(
      BUDGET_CUSTOM_CATEGORIES_QUERY_KEY,
    );
  const prefetchedUpdatedAt =
    keyState?.dataUpdatedAt || rootState?.dataUpdatedAt || undefined;

  const query = useQuery({
    queryKey,
    queryFn: fetchBudgetCustomCategories,
    enabled,
    initialData: prefetched,
    initialDataUpdatedAt: prefetchedUpdatedAt,
    staleTime: 60_000,
  });

  const saveMutation = useMutation({
    mutationFn: patchBudgetCustomCategories,
    onSuccess: (categories) => {
      queryClient.setQueryData(queryKey, categories);
      const scopeKey = queryKey[1];
      if (scopeKey === "me" || scopeKey === "all") {
        queryClient.setQueryData(
          BUDGET_CUSTOM_CATEGORIES_QUERY_KEY,
          categories,
        );
        queryClient.setQueryData(
          budgetCustomCategoriesQueryKey("me"),
          categories,
        );
        queryClient.setQueryData(
          budgetCustomCategoriesQueryKey("all"),
          categories,
        );
      }
    },
  });

  useEffect(() => {
    if (
      !enabled ||
      migrationStarted.current ||
      query.isLoading ||
      query.isError
    ) {
      return;
    }
    migrationStarted.current = true;

    const legacy = readLegacyCustomBudgetCategoryLabels();
    if (legacy.length === 0) return;
    if ((query.data?.length ?? 0) > 0) {
      clearLegacyCustomBudgetCategoryStorage();
      return;
    }

    const rows = legacyLocalCustomCategoriesToRows(legacy);
    if (rows.length === 0) {
      clearLegacyCustomBudgetCategoryStorage();
      return;
    }

    void patchBudgetCustomCategories({ categories: rows })
      .then((categories) => {
        queryClient.setQueryData(queryKey, categories);
        clearLegacyCustomBudgetCategoryStorage();
      })
      .catch(() => {
        migrationStarted.current = false;
      });
  }, [
    enabled,
    query.data,
    query.isError,
    query.isLoading,
    queryClient,
    queryKey,
  ]);

  const readCategories = useCallback(() => {
    return (
      queryClient.getQueryData<BudgetCustomCategory[]>(queryKey) ??
      query.data ??
      []
    );
  }, [query.data, queryClient, queryKey]);

  const saveCategories = useCallback(
    async (
      categories: BudgetCustomCategory[],
      rename?: BudgetCustomCategoryRename,
    ) => {
      return saveMutation.mutateAsync(
        rename ? { categories, rename } : { categories },
      );
    },
    [saveMutation],
  );

  const persistNewCategories = useCallback(
    async (
      rows: readonly ({
        label: string;
        flow: BudgetFlow;
      } & BudgetCustomCategoryInsertDefaults)[],
    ) => {
      const next = [...readCategories()];
      let changed = false;
      for (const row of rows) {
        const insert = budgetCustomCategoryToInsert(
          row.label,
          row.flow,
          next,
          row,
        );
        if (!insert) continue;
        next.push(insert);
        changed = true;
      }
      if (!changed) return next;
      return saveCategories(next);
    },
    [readCategories, saveCategories],
  );

  const upsertCategory = useCallback(
    async (row: BudgetCustomCategory) => {
      // Prefer latest cache (not a stale render closure) to avoid lost updates.
      const current = readCategories();
      const key = customCategoryKey(row);
      const existing = current.find((item) => customCategoryKey(item) === key);
      const next = existing
        ? current.map((item) =>
            customCategoryKey(item) === key ? { ...item, ...row } : item,
          )
        : [...current, row];
      return saveCategories(next);
    },
    [readCategories, saveCategories],
  );

  const updateCategory = useCallback(
    async (from: BudgetCustomCategory, to: BudgetCustomCategory) => {
      const plan = planBudgetCustomCategoryUpdate(readCategories(), from, to);
      if (!plan.ok) {
        throw new Error(plan.reason === "duplicate" ? "duplicate" : "missing");
      }
      return saveCategories(plan.categories, plan.rename ?? undefined);
    },
    [readCategories, saveCategories],
  );

  const removeCategory = useCallback(
    async (row: Pick<BudgetCustomCategory, "label" | "flow">) => {
      const current = readCategories();
      const key = customCategoryKey(row);
      const next = current.filter((item) => customCategoryKey(item) !== key);
      return saveCategories(next);
    },
    [readCategories, saveCategories],
  );

  const hasCategory = useCallback(
    (label: string, flow: BudgetFlow) =>
      findBudgetCustomCategory(query.data ?? [], label, flow) != null,
    [query.data],
  );

  const categories = query.data ?? [];
  const palette = resolveBudgetCategoryPalette(categories);

  return {
    categories,
    palette,
    isLoading: query.isLoading,
    isSaving: saveMutation.isPending,
    error: query.error ?? saveMutation.error,
    saveCategories,
    persistNewCategories,
    upsertCategory,
    updateCategory,
    removeCategory,
    hasCategory,
    refetch: query.refetch,
  };
}
