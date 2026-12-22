"use client";

import { useMemo } from "react";

import { protectNumericDisplay } from "@/lib/captain/core/formatters";
import { numberFormatLocale } from "@/lib/i18n/config";

/** Plain locale number with up to `maxFractionDigits` (years, months). */
export function useCalculatorDecimal(
  formatLocale: string,
  maxFractionDigits: number,
): (value: number) => string {
  return useMemo(() => {
    const format = new Intl.NumberFormat(numberFormatLocale(formatLocale), {
      minimumFractionDigits: 0,
      maximumFractionDigits: maxFractionDigits,
    });
    return (value: number) => protectNumericDisplay(format.format(value));
  }, [formatLocale, maxFractionDigits]);
}
