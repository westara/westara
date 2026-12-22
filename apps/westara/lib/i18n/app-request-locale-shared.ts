/**
 * Request locale for product app — EN/DE full UI plus marketing funnel locales
 * for auth chrome continuity (messages may overlay EN base).
 */

import {
  MARKETING_LOCALE_OPTIONS,
  MARKETING_LOCALES,
  type MarketingLocale,
  parseMarketingLocale,
  pickMarketingLocaleFromAcceptLanguage,
} from "@captain/marketing-shared";

import {
  type CaptainLocale,
  DEFAULT_CAPTAIN_LOCALE,
  isCaptainLocale,
  normalizeCaptainLocale,
} from "@/lib/i18n/config";

/** App request locale = marketing catalog (en/de + funnel languages). */
export type AppRequestLocale = MarketingLocale;

export const DEFAULT_APP_REQUEST_LOCALE: AppRequestLocale =
  DEFAULT_CAPTAIN_LOCALE;

/** Full catalog for auth funnel locale switchers (native labels). */
export const APP_REQUEST_LOCALE_OPTIONS = MARKETING_LOCALE_OPTIONS;

export const APP_REQUEST_LOCALES = MARKETING_LOCALES;

const APP_REQUEST_LOCALE_SET = new Set<string>(MARKETING_LOCALES);

export function isAppRequestLocale(
  value: string | null | undefined,
): value is AppRequestLocale {
  return value != null && APP_REQUEST_LOCALE_SET.has(value);
}

/** Accept bare codes or BCP 47 tags (`es-ES` → `es`). */
export function normalizeAppRequestLocale(
  value: string | null | undefined,
): AppRequestLocale | null {
  return parseMarketingLocale(value);
}

/**
 * Full product message catalogs exist for the full marketing catalog (11 locales).
 * Other funnel locales use EN base + auth overlays.
 */
export function isFullProductUiLocale(
  locale: AppRequestLocale | string,
): locale is CaptainLocale {
  return isCaptainLocale(locale);
}

/** Map any app request locale onto the product UI catalog. */
export function toCaptainUiLocale(
  locale: string | null | undefined,
): CaptainLocale {
  return normalizeCaptainLocale(locale) ?? DEFAULT_CAPTAIN_LOCALE;
}

const FORMAT_LOCALE_BY_CODE: Record<AppRequestLocale, string> = {
  en: "en-DE",
  de: "de-DE",
  es: "es-ES",
  fr: "fr-FR",
  it: "it-IT",
  pt: "pt-PT",
  nl: "nl-NL",
  da: "da-DK",
  pl: "pl-PL",
  el: "el-GR",
  ru: "ru-RU",
};

/** Intl.NumberFormat / DateTimeFormat tag for an app request locale. */
export function formatLocaleForAppRequestLocale(
  locale: AppRequestLocale,
): string {
  return FORMAT_LOCALE_BY_CODE[locale] ?? "en-DE";
}

export type ResolveAppRequestLocaleInput = {
  /** `?locale=` handoff header. Explicit for this navigation. */
  handoff?: string | null;
  cookie?: string | null;
  storedPreference?: string | null;
  acceptLanguage?: string | null;
};

/**
 * Page handoff → cookie (explicit on this browser) → device Accept-Language
 * → stored profile → default.
 *
 * Device language beats the profile row. New accounts used to persist the
 * column default `en`, which then hid a German phone after sign-in.
 * A language toggle still wins: it writes the cookie first.
 */
export function resolveAppRequestLocale(
  input: ResolveAppRequestLocaleInput,
): AppRequestLocale {
  const fromHandoff = normalizeAppRequestLocale(input.handoff);
  if (fromHandoff) return fromHandoff;

  const fromCookie = normalizeAppRequestLocale(input.cookie);
  if (fromCookie) return fromCookie;

  const fromDevice = pickMarketingLocaleFromAcceptLanguage(
    input.acceptLanguage,
  );
  if (fromDevice) return fromDevice;

  const stored = normalizeCaptainLocale(input.storedPreference);
  if (stored) return stored;

  return DEFAULT_CAPTAIN_LOCALE;
}
