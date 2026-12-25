import {
  DEFAULT_CAPTAIN_LOCALE,
  formatLocaleForUiLocale,
  inputNumberFormatLocale,
} from "@/lib/i18n/config";

const DEFAULT_INPUT_LOCALE = formatLocaleForUiLocale(DEFAULT_CAPTAIN_LOCALE);

export type GermanNumberFormatOptions = {
  minFractionDigits?: number;
  maxFractionDigits?: number;
  /**
   * Thousand separators. Named `grouping` (not Intl's `useGrouping`) so React
   * Compiler / hooks rules never treat option property access as a Hook.
   */
  grouping?: boolean;
  trimTrailingZeros?: boolean;
  /** Display locale — product locales remap to European separators. */
  formatLocale?: string;
};

/** Typographic minus (U+2212) or en dash (U+2013) in front → ASCII `-`. */
function normalizeLeadingMinus(s: string): string {
  return /^[\u2212\u2013]/.test(s) ? `-${s.slice(1)}` : s;
}

/** Parse German, English, and import-style numeric strings. */
export function parseNumber(value: unknown): number | undefined {
  if (value == null || value === "") return undefined;
  if (typeof value === "number")
    return Number.isFinite(value) ? value : undefined;

  let s = normalizeLeadingMinus(
    String(value)
      .trim()
      .replace(/[€$%\s\u00a0]/g, ""),
  );
  if (!s.length) return undefined;

  if (s.includes(",") && s.includes(".")) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
      s = s.replace(/\./g, "").replace(",", ".");
    } else {
      s = s.replace(/,/g, "");
    }
  } else if (s.includes(",") && !s.includes(".")) {
    const commaCount = (s.match(/,/g) ?? []).length;
    if (commaCount > 1 || /^\d{1,3}(,\d{3})+$/.test(s)) {
      s = s.replace(/,/g, "");
    } else {
      s = s.replace(",", ".");
    }
  }

  const n = Number(s);
  return Number.isFinite(n) ? n : undefined;
}

/** German broker share counts: `3.300` → 3300, `10.000` → 10000. */
const GERMAN_DOT_THOUSANDS_QTY = /^\d{1,3}(\.\d{3})+$/;

/** German money without cents: `12.345` → 12345, `67.890` → 67890. */
const GERMAN_DOT_THOUSANDS_MONEY = /^\d{1,3}(\.\d{3})+$/;

export function parseGermanShareQuantity(value: unknown): number | undefined {
  if (value == null || value === "") return undefined;
  const raw = String(value)
    .trim()
    .replace(/[€$%\s\u00a0]/g, "");
  if (!raw.length) return undefined;
  if (GERMAN_DOT_THOUSANDS_QTY.test(raw)) {
    const n = Number(raw.replace(/\./g, ""));
    return Number.isFinite(n) ? n : undefined;
  }
  return parseNumber(value);
}

export function parseGermanNumberInput(value: string): number | null {
  if (value == null || value === "") return null;
  const raw = normalizeLeadingMinus(
    String(value)
      .trim()
      .replace(/[€$%\s\u00a0]/g, ""),
  );
  if (!raw.length) return null;
  // Typed UI: one comma is a decimal (`1,059` → 1.059). parseNumber still
  // treats `\d{1,3},\d{3}` as US thousands, which the Kurs field 1000×s.
  if (/^-?\d+,\d+$/.test(raw)) {
    const n = Number(raw.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  const parsed = parseNumber(value);
  return parsed === undefined ? null : parsed;
}

/**
 * Parse German-formatted money (price, amount).
 * Handles `12.345,60`, `67.890,50`, and bare thousands `12.345` → 12345.
 * With a 0 in front it is a decimal: `0,125` and `0.125` → 0.125.
 */
export function parseGermanMoneyInput(value: unknown): number | null {
  if (value == null || value === "") return null;
  const raw = String(value)
    .trim()
    .replace(/[€$%\s\u00a0]/g, "");
  if (!raw.length) return null;

  // A leading 0 is a decimal, never thousands: a fee of `0,125` is 0.125.
  // parseNumber reads `0,125` as 125.
  if (/^0\d*[.,]/.test(raw)) {
    const n = Number(raw.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }

  if (GERMAN_DOT_THOUSANDS_MONEY.test(raw)) {
    const n = Number(raw.replace(/\./g, ""));
    return Number.isFinite(n) ? n : null;
  }

  const parsed = parseNumber(value);
  return parsed === undefined ? null : parsed;
}

/**
 * {@link parseGermanMoneyInput} for a field that allows minus, such as a bank
 * balance: `-3.214` is -3214, the same amount as without the minus.
 */
export function parseSignedGermanMoneyInput(value: string): number | null {
  const raw = normalizeLeadingMinus(value.trim());
  if (!raw.startsWith("-")) return parseGermanMoneyInput(raw);
  const amount = parseGermanMoneyInput(raw.slice(1));
  // `0 - amount`, so that "-0" is 0 and not -0.
  return amount == null || amount < 0 ? null : 0 - amount;
}

/**
 * Unit **price** (not a cash total). `1,095` / `1.095` is 1.095, not 1 095 —
 * penny-stock and 3-decimal broker prices. Whole thousands still work when
 * the group is `.000` (`55.000` → 55 000, BTC) or there are multiple groups
 * (`1.234.567`). Cash totals stay on {@link parseGermanMoneyInput}.
 */
export function parseGermanPriceInput(value: unknown): number | null {
  if (value == null || value === "") return null;
  const raw = String(value)
    .trim()
    .replace(/[€$%\s\u00a0]/g, "");
  if (!raw.length) return null;

  if (/^\d{1,3}(\.000)+$/.test(raw) || /^\d{1,3}(\.\d{3}){2,}$/.test(raw)) {
    const n = Number(raw.replace(/\./g, ""));
    return Number.isFinite(n) ? n : null;
  }

  // One comma, no dots: always decimal (`1,095` → 1.095). parseNumber still
  // treats `\d{1,3},\d{3}` as US thousands (1095), which 1000×s penny prices.
  if (/^\d+,\d+$/.test(raw)) {
    const n = Number(raw.replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }

  const parsed = parseNumber(value);
  return parsed === undefined ? null : parsed;
}

export function sanitizeGermanDecimalInput(
  raw: string,
  options?: { allowNegative?: boolean },
): string {
  const allowNegative = options?.allowNegative ?? false;
  let s = raw.replace(/\u00a0/g, "").replace(/\s/g, "");

  let negative = false;
  s = normalizeLeadingMinus(s);
  if (allowNegative && s.startsWith("-")) {
    negative = true;
    s = s.slice(1);
  }

  s = s.replace(/[^\d,.]/g, "");

  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma >= 0 && lastDot >= 0) {
    if (lastComma > lastDot) {
      s = s.replace(/\./g, "");
    } else {
      s = s.replace(/,/g, "");
    }
  }

  const sepIdx = Math.max(s.lastIndexOf(","), s.lastIndexOf("."));
  if (sepIdx >= 0) {
    const before = s.slice(0, sepIdx + 1);
    const after = s.slice(sepIdx + 1).replace(/[,.]/g, "");
    s = before + after;
  }

  return negative ? `-${s}` : s;
}

function trimGermanTrailingZeros(formatted: string): string {
  if (!formatted.includes(",")) return formatted;
  const [whole, fraction = ""] = formatted.split(",");
  const trimmedFraction = fraction.replace(/0+$/, "");
  return trimmedFraction ? `${whole},${trimmedFraction}` : whole;
}

export function formatNumberForGermanInput(
  value: number | null | undefined,
  options?: GermanNumberFormatOptions,
): string {
  if (value == null || !Number.isFinite(value)) return "";

  const maxFractionDigits = options?.maxFractionDigits ?? 8;
  const minFractionDigits = options?.minFractionDigits ?? 0;
  const formatted = new Intl.NumberFormat(
    inputNumberFormatLocale(options?.formatLocale ?? DEFAULT_INPUT_LOCALE),
    {
      minimumFractionDigits: minFractionDigits,
      maximumFractionDigits: maxFractionDigits,
      useGrouping: options?.grouping ?? true,
    },
  ).format(value);

  return options?.trimTrailingZeros
    ? trimGermanTrailingZeros(formatted)
    : formatted;
}

/** Format a stored form string for display when the field is not being edited. */
export function formatGermanNumberString(
  value: string,
  options?: GermanNumberFormatOptions,
  parseValue: (value: string) => number | null = parseGermanNumberInput,
): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  const parsed = parseValue(trimmed);
  if (parsed == null) return trimmed;
  return formatNumberForGermanInput(parsed, options);
}
