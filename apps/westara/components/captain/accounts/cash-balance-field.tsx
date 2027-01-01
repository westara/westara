"use client";

import { useId } from "react";

import {
  MoneyAmountField,
  moneyCurrencySymbol,
} from "@/components/captain/money-amount-field";
import { useBaseCurrency } from "@/hooks/use-base-currency";
import type { CashBalanceEntry } from "@/hooks/use-cash-balance-entry";

type CashBalanceFieldProps = {
  entry: CashBalanceEntry;
  /** Says which day the figure is for. */
  label: string;
  autoFocus?: boolean;
  variant?: "default" | "hero";
  onSubmit: () => void;
};

/** The amount for one bank account, with its error right under it. */
export function CashBalanceField({
  entry,
  label,
  autoFocus,
  variant = "default",
  onSubmit,
}: CashBalanceFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const currencyCode = useBaseCurrency();
  const currencySymbol = moneyCurrencySymbol(currencyCode);

  if (variant === "hero") {
    return (
      <form
        className="flex flex-col items-center gap-3 pt-4 pb-2"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <label
          htmlFor={id}
          className="inline-flex cursor-text items-baseline justify-center gap-1.5 border-b border-transparent pb-0.5 transition-colors focus-within:border-[var(--captain-gold)]/55"
        >
          <input
            id={id}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            aria-label={label}
            aria-invalid={entry.error != null}
            aria-describedby={entry.error ? errorId : undefined}
            value={entry.value}
            placeholder="0,00"
            disabled={entry.busy}
            onChange={(event) => entry.change(event.target.value)}
            data-testid="cash-balance-field"
            className="w-48 bg-transparent text-center font-mono text-3xl font-semibold tracking-tight text-foreground placeholder:text-placeholder outline-none disabled:opacity-50 sm:text-4xl"
          />
          <span
            aria-hidden
            className="font-mono text-xl font-medium text-muted-foreground/70 sm:text-2xl"
          >
            {currencySymbol}
          </span>
        </label>
        <span className="rounded-full bg-muted/45 px-3 py-1 text-xs font-medium text-muted-foreground">
          {label}
        </span>
        {entry.error ? (
          <p
            id={errorId}
            role="alert"
            className="captain-type-meta text-center text-pretty text-destructive"
          >
            {entry.error}
          </p>
        ) : null}
      </form>
    );
  }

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
