"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";

import {
  BUDGET_CUSTOM_CATEGORIES_QUERY_KEY,
  type BudgetCustomCategory,
  budgetCustomCategoriesQueryKey,
  normalizeBudgetCustomCategories,
} from "@/lib/captain/budget/budget-custom-categories-shared";

type BudgetCustomCategoriesHydratorProps = {
  categories: BudgetCustomCategory[];
  children: ReactNode;
};

/** Seeds React Query from server-fetched household custom categories. */
export function BudgetCustomCategoriesHydrator({
  categories,
  children,
}: BudgetCustomCategoriesHydratorProps) {
  const queryClient = useQueryClient();
  const data = normalizeBudgetCustomCategories(categories);
  queryClient.setQueryData(BUDGET_CUSTOM_CATEGORIES_QUERY_KEY, data);
  queryClient.setQueryData(budgetCustomCategoriesQueryKey("me"), data);
  queryClient.setQueryData(budgetCustomCategoriesQueryKey("all"), data);
  return children;
}
