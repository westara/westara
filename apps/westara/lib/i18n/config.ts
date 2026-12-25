/** Supported UI locales — extend here and in `formatLocaleForUiLocale` (bank picker home follows the region). */

export const CAPTAIN_LOCALES = [
  "en",
  "de",
  "es",
  "fr",
  "it",
  "pt",
  "nl",
  "da",
  "pl",
  "el",
  "ru",
] as const;

export type CaptainLocale = (typeof CAPTAIN_LOCALES)[number];

export const DEFAULT_CAPTAIN_LOCALE: CaptainLocale = "en";

const LOCALE_SET = new Set<string>(CAPTAIN_LOCALES);

export function isCaptainLocale(
  value: string | null | undefined,
): value is CaptainLocale {
  return value != null && LOCALE_SET.has(value);
}

export function normalizeCaptainLocale(
  value: string | null | undefined,
): CaptainLocale | null {
  if (!value) return null;
  const base = value.trim().toLowerCase().split("-")[0];
  return isCaptainLocale(base) ? base : null;
}

/**
 * Fallback number tag when a caller passes no format locale (German separators).
 * Number, currency and % otherwise follow the UI language (`numberFormatLocale`).
 */
export const PRODUCT_NUMBER_FORMAT_LOCALE = "de-DE";

/** Numeric calendar days are always DD.MM.YYYY. */
export const PRODUCT_DATE_FORMAT_LOCALE = "de-DE";

/**
 * Intl tag derived from UI language.
 * `en` → `en-DE` (English month names, European region).
 * `de` → `de-DE`.
 * `es` → `es-ES`.
 * `fr` → `fr-FR`.
 * `it` → `it-IT`.
 * `pt` → `pt-PT`.
 * `nl` → `nl-NL`.
 * `da` → `da-DK`.
 * `pl` → `pl-PL`.
 * `el` → `el-GR`.
 * `ru` → `ru-DE` (Russian names, European region).
 * Numeric-date formatters remap via `numericDateFormatLocale` so numeric days
 * stay DD.MM.YYYY. Number formatters use `numberFormatLocale`, which follows
 * the UI language (card 353720773).
 */
export function formatLocaleForUiLocale(uiLocale: CaptainLocale): string {
  if (uiLocale === "de") return "de-DE";
  if (uiLocale === "es") return "es-ES";
  if (uiLocale === "fr") return "fr-FR";
  if (uiLocale === "it") return "it-IT";
  if (uiLocale === "pt") return "pt-PT";
  if (uiLocale === "nl") return "nl-NL";
  if (uiLocale === "da") return "da-DK";
  if (uiLocale === "pl") return "pl-PL";
  if (uiLocale === "el") return "el-GR";
  if (uiLocale === "ru") return "ru-DE";
  return "en-DE";
}

/**
 * Bank-picker home country = region of `formatLocaleForUiLocale`.
 * Add a product locale there — the empty list follows automatically.
 * EN/DE stay DE (language ≠ residence).
 */
export function bankHomeCountryFromUiLocale(uiLocale: CaptainLocale): string {
  const region = formatLocaleForUiLocale(uiLocale).split("-")[1]?.toUpperCase();
  return region && /^[A-Z]{2}$/.test(region) ? region : "DE";
}

/** Product UI format tags that keep European separators and day-first dates. */
const EUROPEAN_FORMAT_PREFIXES = [
  "en-de",
  "de",
  "es",
  "fr",
  "it",
  "pt",
  "nl",
  "da",
  "pl",
  "el",
  "ru",
] as const;

function formatTagUsesEuropeanNumberDate(formatLocale: string): boolean {
  const tag = formatLocale.trim().toLowerCase();
  if (!tag) return false;
  return EUROPEAN_FORMAT_PREFIXES.some((prefix) => tag.startsWith(prefix));
}

/**
 * NumberFormat tag for number, currency and % — follows the UI language.
 * `en-DE` (English UI, European region) formats like `en-GB`: English
 * separators with `.` decimals (`129,500`, `62.7%`). ICU `en-DE` itself
 * keeps German separators in plain numbers, so English is pinned to `en-GB`.
 * Every other product locale uses its own Intl locale (`fr-FR` → `129 500 €`).
 */
export function numberFormatLocale(formatLocale: string): string {
  const trimmed = formatLocale.trim();
  if (!trimmed) return PRODUCT_NUMBER_FORMAT_LOCALE;
  const tag = trimmed.toLowerCase();
  if (tag === "en" || tag.startsWith("en-de")) return "en-GB";
  return trimmed;
}

/**
 * Editable number fields keep European separators (`1.234,56`) in every UI
 * language. Their parsers read `31.103` as German thousands and `1,234` as a
 * decimal, so a field shown with English separators would save a different
 * amount. Display formatting follows the UI language (`numberFormatLocale`).
 */
export function inputNumberFormatLocale(formatLocale: string): string {
  const trimmed = formatLocale.trim();
  if (!trimmed || formatTagUsesEuropeanNumberDate(trimmed)) {
    return PRODUCT_NUMBER_FORMAT_LOCALE;
  }
  return trimmed;
}

/** Numeric date tag: DD.MM.YYYY for product locales. */
export function numericDateFormatLocale(formatLocale: string): string {
  const trimmed = formatLocale.trim();
  if (!trimmed || formatTagUsesEuropeanNumberDate(trimmed)) {
    return PRODUCT_DATE_FORMAT_LOCALE;
  }
  return trimmed;
}

/** Day-first dotted dates (`13.08.2026`) — de-* and English-in-Germany. */
export function usesEuropeanDateOrder(formatLocale: string): boolean {
  return formatTagUsesEuropeanNumberDate(formatLocale);
}

export const CAPTAIN_LOCALE_LABELS: Record<
  CaptainLocale,
  { label: string; shortLabel: string }
> = {
  en: { label: "English", shortLabel: "EN" },
  de: { label: "Deutsch", shortLabel: "DE" },
  es: { label: "Español", shortLabel: "ES" },
  fr: { label: "Français", shortLabel: "FR" },
  it: { label: "Italiano", shortLabel: "IT" },
  pt: { label: "Português", shortLabel: "PT" },
  nl: { label: "Nederlands", shortLabel: "NL" },
  da: { label: "Dansk", shortLabel: "DA" },
  pl: { label: "Polski", shortLabel: "PL" },
  el: { label: "Ελληνικά", shortLabel: "EL" },
  ru: { label: "Русский", shortLabel: "RU" },
};
