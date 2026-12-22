"use client";

import type { ComponentProps } from "react";

import { BudgetMoneyAmountField } from "@/components/captain/budget/budget-money-amount-field";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { Label } from "@/components/ui/label";
import { useFormatLocale } from "@/hooks/use-format-locale";

type AmountFieldProps = ComponentProps<typeof BudgetMoneyAmountField>;

/** Amount + date row of the booking mini sheet (split out of the sheet body). */
type BudgetTransactionAmountDateRowProps = {
  formId: string;
  formLabelClass: string;
  mini: { amountLabel: string; amountAria: string; dateLabel: string };
  currencyCode: AmountFieldProps["currencyCode"];
  currencySymbol: AmountFieldProps["currencySymbol"];
  amount: AmountFieldProps["value"];
  onAmountChange: AmountFieldProps["onChange"];
  date: string;
  onDateChange: (isoDate: string) => void;
  disabled: boolean;
};

export function BudgetTransactionAmountDateRow({
  formId,
  formLabelClass,
  mini,
  currencyCode,
  currencySymbol,
  amount,
  onAmountChange,
  date,
  onDateChange,
  disabled,
}: BudgetTransactionAmountDateRowProps) {
  const formatLocale = useFormatLocale();

  return (
    <div className="grid grid-cols-2 items-start gap-3">
      <BudgetMoneyAmountField
        id={`${formId}-amount`}
        label={mini.amountLabel}
        currencyCode={currencyCode}
        currencySymbol={currencySymbol}
        aria-label={mini.amountAria}
        value={amount}
        onChange={onAmountChange}
        format="money"
        disabled={disabled}
        className="min-w-0"
      />
      <div className="budget-form-field min-w-0">
        <Label htmlFor={`${formId}-date`} className={formLabelClass}>
          {mini.dateLabel}
        </Label>
        <LocaleDateInput
          id={`${formId}-date`}
          value={date}
          onChange={onDateChange}
          formatLocale={formatLocale}
          disabled={disabled}
          className="budget-form-input budget-form-date h-11 w-full py-0"
        />
      </div>
    </div>
  );
}
