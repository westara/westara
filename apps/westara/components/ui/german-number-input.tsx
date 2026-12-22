"use client";

import * as React from "react";
import { useRef, useState } from "react";

import { Input } from "@/components/ui/input";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  formatGermanNumberString,
  type GermanNumberFormatOptions,
  parseGermanNumberInput,
  sanitizeGermanDecimalInput,
} from "@/lib/captain/core/number-input-shared";
import { cn } from "@/lib/utils";

type LocaleNumberInputProps = Omit<
  React.ComponentProps<typeof Input>,
  "type" | "inputMode" | "value" | "onChange" | "lang"
> & {
  value: string;
  onChange: (value: string) => void;
  maxFractionDigits?: number;
  minFractionDigits?: number;
  allowNegative?: boolean;
  formatOnBlur?: boolean;
  /** Whether to show thousand separators (maps to Intl `useGrouping`). */
  grouping?: boolean;
  trimTrailingZeros?: boolean;
  /** Display locale — defaults to UI format locale. */
  formatLocale?: string;
  /** Parse on blur / idle format. Price fields must not use money thousands. */
  parseValue?: (value: string) => number | null;
};

export const LocaleNumberInput = React.forwardRef<
  HTMLInputElement,
  LocaleNumberInputProps
>(function LocaleNumberInput(
  {
    value,
    onChange,
    maxFractionDigits = 8,
    minFractionDigits = 0,
    allowNegative = false,
    formatOnBlur = true,
    grouping = true,
    trimTrailingZeros = false,
    formatLocale: formatLocaleProp,
    parseValue = parseGermanNumberInput,
    className,
    onFocus,
    onBlur,
    id,
    enterKeyHint = "done",
    ...props
  },
  ref,
) {
  const uiFormatLocale = useFormatLocale();
  const formatLocale = formatLocaleProp ?? uiFormatLocale;
  const [editingValue, setEditingValue] = useState<string | null>(null);
  const dirtyRef = useRef(false);

  const formatOptions: GermanNumberFormatOptions = {
    maxFractionDigits,
    minFractionDigits,
    grouping,
    trimTrailingZeros,
    formatLocale,
  };

  const display =
    editingValue ??
    (formatOnBlur
      ? formatGermanNumberString(value, formatOptions, parseValue)
      : value);

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const next = sanitizeGermanDecimalInput(event.target.value, {
      allowNegative,
    });
    dirtyRef.current = true;
    setEditingValue(next);
    onChange(next);
  }

  function handleFocus(event: React.FocusEvent<HTMLInputElement>) {
    dirtyRef.current = false;
    setEditingValue(value);
    onFocus?.(event);
  }

  function handleBlur(event: React.FocusEvent<HTMLInputElement>) {
    if (formatOnBlur && dirtyRef.current) {
      const formatted = formatGermanNumberString(
        editingValue ?? value,
        formatOptions,
        parseValue,
      );
      onChange(formatted);
    }
    dirtyRef.current = false;
    setEditingValue(null);
    onBlur?.(event);
  }

  return (
    <Input
      ref={ref}
      id={id}
      type="text"
      inputMode="decimal"
      lang={formatLocale}
      autoComplete="off"
      spellCheck={false}
      value={display}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      enterKeyHint={enterKeyHint}
      className={cn("font-mono tabular-nums", className)}
      {...props}
    />
  );
});

/** @deprecated Use `LocaleNumberInput`. */
export const GermanNumberInput = LocaleNumberInput;
