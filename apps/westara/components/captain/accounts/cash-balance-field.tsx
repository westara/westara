"use client";

import { useId } from "react";

import { MoneyAmountField } from "@/components/captain/money-amount-field";
import type { CashBalanceEntry } from "@/hooks/use-cash-balance-entry";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { inputNumberFormatLocale } from "@/lib/i18n/config";

type CashBalanceFieldProps = {
  entry: CashBalanceEntry;
  /** Says which day the figure is for. */
  label: string;
  autoFocus?: boolean;
  onSubmit: () => void;
};

/** The amount for one bank account, with its error right under it. */
export function CashBalanceField({
  entry,
  label,
  autoFocus,
  onSubmit,
}: CashBalanceFieldProps) {
  const id = useId();
  const formatLocale = useFormatLocale();
  const errorId = `${id}-error`;
  return (
    <form
      className="space-y-1.5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <MoneyAmountField
        id={id}
        label={label}
        showCurrencyInLabel={false}
        allowNegative
        value={entry.value}
        onChange={entry.change}
        placeholder={new Intl.NumberFormat(
          inputNumberFormatLocale(formatLocale),
          {
            minimumFractionDigits: 2,
          },
        ).format(0)}
        disabled={entry.busy}
        autoFocus={autoFocus}
        aria-invalid={entry.error != null}
        aria-describedby={entry.error ? errorId : undefined}
        labelClassName="captain-type-meta font-medium text-muted-foreground"
        data-testid="cash-balance-field"
      />
      {entry.error ? (
        <p
          id={errorId}
          role="alert"
          className="captain-type-meta text-pretty text-destructive"
        >
          {entry.error}
        </p>
      ) : null}
    </form>
  );
}
