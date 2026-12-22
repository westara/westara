/**
 * Locale for the public cancellation mail when the form did not send one.
 * Locale cookie, then Accept-Language, else German (the legal copy's home).
 */

import {
  lastValidLocaleCookieValue,
  pickMarketingLocaleFromAcceptLanguage,
} from "@captain/marketing-shared";
import {
  type AppRequestLocale,
  normalizeAppRequestLocale,
} from "@/lib/i18n/app-request-locale-shared";
import { CAPTAIN_LOCALE_COOKIE } from "@/lib/i18n/locale-preference-shared";

function cookieValues(header: string | null, name: string): string[] {
  if (!header) return [];
  const values: string[] = [];
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== name) continue;
    values.push(part.slice(index + 1).trim());
  }
  return values;
}

export function resolveCancellationRequestLocale(
  headers: Pick<Headers, "get">,
): AppRequestLocale {
  const cookie = normalizeAppRequestLocale(
    lastValidLocaleCookieValue(
      cookieValues(headers.get("cookie"), CAPTAIN_LOCALE_COOKIE),
    ),
  );
  return (
    cookie ??
    pickMarketingLocaleFromAcceptLanguage(headers.get("accept-language")) ??
    "de"
  );
}
