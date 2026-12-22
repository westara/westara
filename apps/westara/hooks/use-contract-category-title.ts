"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";

import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { contractCategoryTitle } from "@/lib/captain/contracts/contracts-table-shared";

/**
 * Category title on Verträge. Debt repayment wears the same Finanzierung
 * label as the Übersicht Konten card (`bridge.kpi.accountsObligations`).
 */
export function useContractCategoryTitle() {
  const { categoryLabel } = useBudgetCopy();
  const financingLabel = useTranslations("bridge")("kpi.accountsObligations");
  return useCallback(
    (category: string) =>
      contractCategoryTitle(category, categoryLabel, financingLabel),
    [categoryLabel, financingLabel],
  );
}
