/** Shared UI constants/helpers for Price listing setup (client-only). */

import type { InstrumentSetupCopy } from "@/hooks/use-instrument-setup-copy";
import { DEFAULT_FORMAT_LOCALE } from "@/lib/captain/core/formatters";
import type { InstrumentSetupValues } from "@/lib/captain/pricing/instrument-shared";
import { numberFormatLocale } from "@/lib/i18n/config";

export const INSTRUMENT_SETUP_SELECT_CLASS =
  "captain-select captain-focus-ring h-11 w-full text-sm disabled:cursor-not-allowed disabled:opacity-50";

export const INSTRUMENT_SETUP_INPUT_CLASS =
  "captain-input captain-focus-ring h-11 font-mono uppercase";

export const INSTRUMENT_SETUP_FIELD_STACK = "min-w-0 space-y-2.5";

export const INSTRUMENT_SETUP_IDENTIFIER_INPUT_PROPS = {
  spellCheck: false,
  autoComplete: "off" as const,
  autoCorrect: "off" as const,
  autoCapitalize: "off" as const,
  translate: "no" as const,
};

export type QuoteTestState = {
  ok: boolean;
  priceEur: number | null;
  source: string | null;
  error: string | null;
  changePct?: number | null;
  resolvedTicker?: string | null;
  nativeCurrency?: string | null;
  priceNative?: number | null;
};

export type InstrumentSetupFieldsProps = {
  formId: string;
  displaySymbol: string;
  values: InstrumentSetupValues;
  onChange: (values: InstrumentSetupValues) => void;
  onQuoteVerified?: (verified: boolean, quote?: QuoteTestState | null) => void;
  /** Hide intro when the parent sheet already explains the task. */
  showIntro?: boolean;
  /** Return false to block navigation (e.g. unsaved changes). */
  onNavigateAway?: (href?: string) => boolean;
  /** Instrument display name for WKN/ISIN quote resolution. */
  instrumentName?: string | null;
  disabled?: boolean;
};

export function formatListingCurrencyLine(
  input: {
    nativeCurrency?: string | null;
    priceNative?: number | null;
  },
  copy: InstrumentSetupCopy,
  formatLocale: string = DEFAULT_FORMAT_LOCALE,
): string | null {
  const code = input.nativeCurrency?.trim().toUpperCase() ?? "";
  if (!code) return null;
  if (code === "EUR" || code === "EURX") {
    return copy.exchangeCurrencyEur;
  }
  if (
    input.priceNative != null &&
    Number.isFinite(input.priceNative) &&
    input.priceNative > 0
  ) {
    try {
      const currency = code.length === 3 ? code : "USD";
      const native = new Intl.NumberFormat(numberFormatLocale(formatLocale), {
        style: "currency",
        currency,
        maximumFractionDigits: 4,
      }).format(input.priceNative);
      return copy.exchangeNative(native, currency);
    } catch {
      return copy.exchangeCurrencyCode(code);
    }
  }
  return copy.exchangeCurrencyCode(code);
}

export function guardedLinkClick(
  event: React.MouseEvent<HTMLAnchorElement>,
  onNavigateAway?: (href?: string) => boolean,
) {
  if (!onNavigateAway) return;
  const href = event.currentTarget.getAttribute("href") ?? undefined;
  if (!onNavigateAway(href)) {
    event.preventDefault();
  }
}
