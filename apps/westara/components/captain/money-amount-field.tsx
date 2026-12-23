"use client";

import { forwardRef } from "react";

import { GermanNumberInput } from "@/components/ui/german-number-input";
import { Label } from "@/components/ui/label";
import { parseSignedGermanMoneyInput } from "@/lib/captain/core/number-input-shared";
import { cn } from "@/lib/utils";

const DEFAULT_LABEL_CLASS =
  "budget-form-label text-xs font-medium tracking-normal normal-case";

/** Glyph for common fiat codes — fall back to ISO code. */
export function moneyCurrencySymbol(code: string): string {
  const c = code.trim().toUpperCase();
  if (c === "EUR") return "€";
  if (c === "USD") return "$";
  if (c === "GBP") return "£";
  if (c === "CHF") return "Fr.";
  if (c === "JPY") return "¥";
  return c || "€";
}

export type MoneyAmountFieldProps = {
  id: string;
  /** Field title without currency code (e.g. Planned, Amount, Fee). */
  label: string;
  /** ISO code shown in the label as `Label · EUR`. Default EUR. */
  currencyCode?: string;
  /** Glyph inside the field. Default €. */
  currencySymbol?: string;
  /** When false, label is only `label` (no · CODE). Default true. */
  showCurrencyInLabel?: boolean;
  /** When true, omit the visible label (still expose aria-label). */
  hideLabel?: boolean;
  /** Stable id on the Label element (for aria-labelledby sections). */
  labelId?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  autoFocus?: boolean;
  maxFractionDigits?: number;
  minFractionDigits?: number;
  grouping?: boolean;
  trimTrailingZeros?: boolean;
  /** Giro opening balance and other signed saldos. */
  allowNegative?: boolean;
  /**
   * Parse on blur. Default reads money: `3.214` is 3214. The save must use a
   * money parser too. Kurs must use a price parser so `1,059` stays 1.059.
   */
  parseValue?: (value: string) => number | null;
  "aria-invalid"?: boolean;
  /** Override label styles (e.g. logbook `captain-field-label`). */
  labelClassName?: string;
  className?: string;
  "data-testid"?: string;
  /** Short control inside the field, left of the currency glyph. */
  fillLabel?: string;
  fillAriaLabel?: string;
  onFill?: () => void;
};

/**
 * App-standard money entry control.
 * Hairline box · mono amount · fixed currency suffix (Planned · EUR reference).
 * Prefer this over bare LocaleNumberInput for EUR/fiat amounts.
 */
export const MoneyAmountField = forwardRef<
  HTMLInputElement,
  MoneyAmountFieldProps
>(function MoneyAmountField(
  {
    id,
    label,
    currencyCode = "EUR",
    currencySymbol = "€",
    showCurrencyInLabel = true,
    hideLabel = false,
    labelId,
    "aria-label": ariaLabel,
    "aria-describedby": ariaDescribedBy,
    value,
    onChange,
    placeholder = "0",
    disabled = false,
    required = false,
    name,
    autoFocus = false,
    maxFractionDigits = 2,
    minFractionDigits = 2,
    grouping = false,
    trimTrailingZeros = false,
    allowNegative = false,
    parseValue = parseSignedGermanMoneyInput,
    "aria-invalid": ariaInvalid,
    labelClassName,
    className,
    "data-testid": dataTestId,
    fillLabel,
    fillAriaLabel,
    onFill,
  },
  ref,
) {
  const visibleLabel = showCurrencyInLabel
    ? `${label} · ${currencyCode}`
    : label;
  const resolvedAria = ariaLabel ?? visibleLabel;

  return (
    <div className={cn("budget-form-field captain-money-field", className)}>
      {hideLabel ? null : (
        <Label
          id={labelId}
          htmlFor={id}
          className={cn(DEFAULT_LABEL_CLASS, labelClassName)}
        >
          {visibleLabel}
        </Label>
      )}
      <div
        className={cn(
          "budget-form-amount-wrap captain-money-amount-wrap",
          onFill && fillLabel && "captain-money-amount-wrap--fill",
        )}
      >
        <GermanNumberInput
          ref={ref}
          id={id}
          name={name}
          data-testid={dataTestId}
          aria-label={resolvedAria}
          aria-describedby={ariaDescribedBy}
          aria-invalid={ariaInvalid}
          className="budget-form-amount captain-money-amount"
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          disabled={disabled}
          required={required}
          autoFocus={autoFocus}
          autoComplete="off"
          data-1p-ignore
          data-lpignore="true"
          data-form-type="other"
          maxFractionDigits={maxFractionDigits}
          minFractionDigits={minFractionDigits}
          grouping={grouping}
          trimTrailingZeros={trimTrailingZeros}
          allowNegative={allowNegative}
          parseValue={parseValue}
        />
        {onFill && fillLabel ? (
          <button
            type="button"
            className="captain-money-fill captain-focus-ring"
            aria-label={fillAriaLabel ?? fillLabel}
            disabled={disabled}
            data-cash-fill-amount
            onClick={onFill}
          >
            {fillLabel}
          </button>
        ) : null}
        <span
          className="budget-form-amount-currency captain-money-amount-currency"
          aria-hidden="true"
        >
          {currencySymbol}
        </span>
      </div>
    </div>
  );
});
