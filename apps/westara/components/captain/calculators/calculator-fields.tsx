"use client";

import type { ReactNode } from "react";
import {
  type CalculatorHelp,
  CalculatorInfoTip,
} from "@/components/captain/calculators/calculator-info-tip";
import { CALCULATOR_CARD_CLASS } from "@/components/captain/calculators/calculator-results";
import {
  MoneyAmountField,
  moneyCurrencySymbol,
} from "@/components/captain/money-amount-field";
import { LocaleNumberInput } from "@/components/ui/german-number-input";
import { Label } from "@/components/ui/label";
import { parseCalculatorAmount } from "@/lib/captain/calculators/calculator-input-shared";

export const CALCULATOR_FIELD_LABEL_CLASS =
  "budget-form-label text-xs font-medium tracking-normal normal-case";
export const CALCULATOR_HINT_CLASS = "captain-type-meta text-muted-foreground";

/**
 * Inputs column: title above the card, like the results column beside it,
 * so both titles and both first cards share one baseline.
 */
export function CalculatorInputsSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="min-w-0 space-y-3">
      <h2 id={id} className="bridge-section-label">
        {title}
      </h2>
      <div className={`${CALCULATOR_CARD_CLASS} space-y-5 p-4 sm:p-5`}>
        {children}
      </div>
    </section>
  );
}

/** Hint caption under a field, with the longer explanation behind an ⓘ. */
function CalculatorFieldHint({
  id,
  hint,
  help,
}: {
  id: string;
  hint: string | null;
  help: CalculatorHelp | null;
}) {
  if (!hint && !help) return null;
  return (
    <div className="flex items-start justify-between gap-2">
      {hint ? (
        <p id={id} className={`${CALCULATOR_HINT_CLASS} min-w-0`}>
          {hint}
        </p>
      ) : (
        <span />
      )}
      {help ? <CalculatorInfoTip help={help} /> : null}
    </div>
  );
}

/** Whole-amount money field, grouped on blur, with an optional "fill" button. */
export function CalculatorMoneyField({
  id,
  label,
  currency,
  value,
  onChange,
  hint,
  help = null,
  fillLabel,
  fillAriaLabel,
  onFill,
  testId,
}: {
  id: string;
  label: string;
  currency: string;
  value: string;
  onChange: (value: string) => void;
  hint: string | null;
  /** Longer explanation behind an ⓘ next to the hint. */
  help?: CalculatorHelp | null;
  fillLabel?: string;
  fillAriaLabel?: string;
  onFill?: (() => void) | null;
  testId: string;
}) {
  const hintId = `${id}-hint`;
  return (
    <div className="space-y-1.5">
      <MoneyAmountField
        id={id}
        label={label}
        currencyCode={currency}
        currencySymbol={moneyCurrencySymbol(currency)}
        value={value}
        onChange={onChange}
        minFractionDigits={0}
        maxFractionDigits={0}
        grouping
        // Read the grouped value back as money: `36.000` is 36,000, not 36.
        parseValue={parseCalculatorAmount}
        aria-describedby={hint ? hintId : undefined}
        fillLabel={onFill ? fillLabel : undefined}
        fillAriaLabel={fillAriaLabel}
        onFill={onFill ?? undefined}
        data-testid={testId}
      />
      <CalculatorFieldHint id={hintId} hint={hint} help={help} />
    </div>
  );
}

/** Percent or year entry: locale decimals, optional unit glyph, hint line. */
export function CalculatorNumberField({
  id,
  label,
  hint,
  help = null,
  value,
  onChange,
  unit,
  allowNegative = false,
  maxFractionDigits = 2,
  testId,
}: {
  id: string;
  label: string;
  hint: string | null;
  /** Longer explanation behind an ⓘ next to the hint. */
  help?: CalculatorHelp | null;
  value: string;
  onChange: (value: string) => void;
  unit?: string;
  allowNegative?: boolean;
  maxFractionDigits?: number;
  testId: string;
}) {
  const hintId = `${id}-hint`;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className={CALCULATOR_FIELD_LABEL_CLASS}>
        {label}
      </Label>
      <div className="relative">
        <LocaleNumberInput
          id={id}
          value={value}
          onChange={onChange}
          maxFractionDigits={maxFractionDigits}
          grouping={false}
          allowNegative={allowNegative}
          className={
            unit
              ? "captain-input h-10 pr-8 font-mono tabular-nums"
              : "captain-input h-10 font-mono tabular-nums"
          }
          aria-describedby={hint ? hintId : undefined}
          data-testid={testId}
        />
        {unit ? (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 right-3 flex items-center font-mono text-sm text-muted-foreground"
          >
            {unit}
          </span>
        ) : null}
      </div>
      <CalculatorFieldHint id={hintId} hint={hint} help={help} />
    </div>
  );
}
