"use client";

import { useMemo } from "react";

import { useBaseCurrency } from "@/hooks/use-base-currency";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import {
  formatBudgetExpenseActual,
  formatBudgetFlowActual,
} from "@/lib/captain/budget/budget-format-shared";
import {
  formatMoney,
  formatMoneyChartAxis,
  formatSignedMoney,
  formatSignedMoneyCompact,
} from "@/lib/captain/core/formatters";

/** Format portfolio-base amounts with the captain's reporting currency. */
export function useFormatBaseMoney() {
  const currency = useBaseCurrency();
  const formatLocale = useFormatLocale();

  return useMemo(
    () => ({
      currency,
      formatLocale,
      money: (value: number, precise = true) =>
        formatMoney(value, currency, precise, formatLocale),
      signed: (value: number | null | undefined) =>
        formatSignedMoney(value, currency, formatLocale),
      signedCompact: (value: number | null | undefined) =>
        formatSignedMoneyCompact(value, currency, formatLocale),
      chartAxis: (value: number) =>
        formatMoneyChartAxis(value, currency, formatLocale),
      flowActual: (amount: number, flow: BudgetFlow, precise = true) =>
        formatBudgetFlowActual(amount, flow, precise, formatLocale, currency),
      expenseActual: (amount: number, precise = true) =>
        formatBudgetExpenseActual(amount, precise, formatLocale, currency),
    }),
    [currency, formatLocale],
  );
}
