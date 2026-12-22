"use client";

/**
 * Budget alias for the app-standard money control.
 * Prefer `@/components/captain/money-amount-field` for new code.
 */

import { forwardRef } from "react";

import {
  MoneyAmountField,
  type MoneyAmountFieldProps,
} from "@/components/captain/money-amount-field";
import { BUDGET_MONEY_INPUT_FORMAT } from "@/lib/captain/budget/budget-money-input-shared";

type BudgetMoneyAmountFieldProps = Omit<
  MoneyAmountFieldProps,
  "maxFractionDigits" | "minFractionDigits" | "grouping"
> & {
  /**
   * Call-site clarity only — both map to the same 2dp EUR ledger format
   * (`BUDGET_MONEY_INPUT_FORMAT` / `BUDGET_PLANNED_INPUT_FORMAT` alias).
   */
  format?: "money" | "planned";
};

export const BudgetMoneyAmountField = forwardRef<
  HTMLInputElement,
  BudgetMoneyAmountFieldProps
>(function BudgetMoneyAmountField(
  {
    format: _format = "money",
    currencyCode = "EUR",
    currencySymbol = "€",
    ...rest
  },
  ref,
) {
  void _format;
  return (
    <MoneyAmountField
      ref={ref}
      currencyCode={currencyCode}
      currencySymbol={currencySymbol}
      maxFractionDigits={BUDGET_MONEY_INPUT_FORMAT.maxFractionDigits}
      minFractionDigits={BUDGET_MONEY_INPUT_FORMAT.minFractionDigits}
      grouping={BUDGET_MONEY_INPUT_FORMAT.grouping}
      {...rest}
    />
  );
});
