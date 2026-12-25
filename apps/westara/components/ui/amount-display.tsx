"use client";

import type { ReactNode } from "react";

import {
  FormattedAmount,
  type FormattedAmountSurface,
} from "@/components/ui/formatted-amount";
import { useBaseCurrency } from "@/hooks/use-base-currency";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { protectNumericDisplay } from "@/lib/captain/core/formatters";
import { numberFormatLocale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

type AmountDisplayProps = {
  value: number;
  currency?: string;
  className?: string;
  /**
   * Type scale for the amount.
   * - **md** (default, 14px) / **lg** (16px): money-critical primaries (AUM, row
   *   values, P&L, cash) — never go below this for scannable finance.
   * - **sm** (12px): secondary companion only (e.g. native FX under a primary).
   *   Do not use for primary money. See UI_GUIDELINES density & scale.
   */
  size?: "sm" | "md" | "lg";
  signed?: boolean;
  /** Forwarded to FormattedAmount — `hero` only for accent Vermögen-scale figures. */
  surface?: FormattedAmountSurface;
  children?: ReactNode;
};

const amountFormatterCache = new Map<string, Intl.NumberFormat>();

function getAmountFormatter(
  locale: string,
  currency: string,
): Intl.NumberFormat {
  const key = `${locale}|${currency}`;
  const cached = amountFormatterCache.get(key);
  if (cached) return cached;
  const formatter = new Intl.NumberFormat(locale, {
    style: currency === "EUR" || currency.length === 3 ? "currency" : "decimal",
    currency: currency.length === 3 ? currency : undefined,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (amountFormatterCache.size >= 64) {
    const oldest = amountFormatterCache.keys().next().value;
    if (oldest !== undefined) amountFormatterCache.delete(oldest);
  }
  amountFormatterCache.set(key, formatter);
  return formatter;
}

function formatAmount(
  value: number,
  currency: string,
  signed: boolean,
  formatLocale: string,
) {
  const abs = Math.abs(value);
  const formatted = getAmountFormatter(
    numberFormatLocale(formatLocale),
    currency,
  ).format(abs);

  if (!signed || value === 0) return protectNumericDisplay(formatted);
  return protectNumericDisplay(value > 0 ? `+${formatted}` : `−${formatted}`);
}

export function amountToneClass(value: number) {
  if (value < 0) return "text-[var(--tx-sell)]";
  if (value > 0) return "text-[var(--captain-gold)]";
  return "text-muted-foreground";
}

export function AmountDisplay({
  value,
  currency,
  className,
  size = "md",
  signed = true,
  surface = "default",
  children,
}: AmountDisplayProps) {
  const formatLocale = useFormatLocale();
  const baseCurrency = useBaseCurrency();
  const resolvedCurrency = currency ?? baseCurrency;
  const classNames = cn(
    "whitespace-nowrap font-mono tabular-nums",
    size === "sm" && "text-xs",
    size === "md" && "text-sm font-medium",
    size === "lg" && "text-base font-semibold",
    amountToneClass(value),
    className,
  );
  const content =
    children ?? formatAmount(value, resolvedCurrency, signed, formatLocale);

  if (typeof content === "string") {
    return (
      <FormattedAmount
        text={content}
        surface={surface}
        className={classNames}
      />
    );
  }

  return <span className={classNames}>{content}</span>;
}
