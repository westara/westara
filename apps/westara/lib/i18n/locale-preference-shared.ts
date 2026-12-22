/** Client + server locale preference constants and pure helpers. */

import {
  type CaptainLocale,
  DEFAULT_CAPTAIN_LOCALE,
  normalizeCaptainLocale,
} from "@/lib/i18n/config";

export const CAPTAIN_LOCALE_STORAGE_KEY = "captain-locale";

export const CAPTAIN_LOCALE_COOKIE = "captain-locale-preference";

export const CAPTAIN_LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function readCaptainLocaleCookie(
  value: string | undefined,
): CaptainLocale | null {
  return normalizeCaptainLocale(value);
}

/**
 * Resolve UI locale for a request.
 *
 * Priority (highest first):
 * 1. **Cookie** — explicit choice in this browser (locale toggle writes it first)
 * 2. **Accept-Language** — this device
 * 3. **Stored profile** — when the device language is missing or unsupported
 * 4. Default `en`
 *
 * Device language beats the profile row so a German phone is not stuck on the
 * `user_settings.locale` default `en`. The toggle still wins via the cookie.
 */
export function resolveCaptainLocale(args: {
  cookie?: string | null;
  storedPreference?: CaptainLocale | null;
  acceptLanguage?: string | null;
}): CaptainLocale {
  return (
    normalizeCaptainLocale(args.cookie) ??
    pickLocaleFromAcceptLanguage(args.acceptLanguage) ??
    args.storedPreference ??
    DEFAULT_CAPTAIN_LOCALE
  );
}

/** Best supported language from Accept-Language (q-aware). */
export function pickLocaleFromAcceptLanguage(
  header: string | null | undefined,
): CaptainLocale | null {
  if (!header) return null;

  const parts = header
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().split(";");
      let q = 1;
      for (const param of params) {
        const match = param.trim().match(/^q=([0-9.]+)$/i);
        if (match) q = Number(match[1]) || 0;
      }
      return { tag: tag?.trim() ?? "", q };
    })
    .filter((part) => part.tag.length > 0)
    .sort((a, b) => b.q - a.q);

  for (const { tag } of parts) {
    const locale = normalizeCaptainLocale(tag);
    if (locale) return locale;
  }

  return null;
}
