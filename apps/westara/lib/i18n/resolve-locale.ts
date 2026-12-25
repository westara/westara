import "server-only";

import {
  CAPTAIN_LOCALE_REQUEST_HEADER,
  pickMarketingLocaleFromAcceptLanguage,
} from "@captain/marketing-shared";
import { headers } from "next/headers";
import { cache } from "react";

import { getSession } from "@/lib/auth/session";
import { getUserLocale } from "@/lib/captain/profile/user-settings";
import {
  type AppRequestLocale,
  normalizeAppRequestLocale,
  resolveAppRequestLocale,
  toCaptainUiLocale,
} from "@/lib/i18n/app-request-locale-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { readAppRequestLocaleFromRequestCookies } from "@/lib/i18n/locale-preference";

/**
 * Full request locale for next-intl (marketing catalog).
 * Handoff, cookie, and device Accept-Language all beat stored profile
 * preference — check those cheap header/cookie sources first so RootLayout
 * never blocks first-chunk HTML/SplashB streaming on session + DB reads.
 */
const resolveRequestAppLocaleCached = cache(
  async (): Promise<AppRequestLocale> => {
    const [headerStore, cookie] = await Promise.all([
      headers(),
      readAppRequestLocaleFromRequestCookies(),
    ]);

    const handoff = headerStore.get(CAPTAIN_LOCALE_REQUEST_HEADER);
    const acceptLanguage = headerStore.get("accept-language");

    const fromHandoff = normalizeAppRequestLocale(handoff);
    if (fromHandoff) return fromHandoff;

    const fromCookie = normalizeAppRequestLocale(cookie);
    if (fromCookie) return fromCookie;

    const fromDevice = pickMarketingLocaleFromAcceptLanguage(acceptLanguage);
    if (fromDevice) return fromDevice;

    let storedPreference: CaptainLocale | null = null;
    const session = await getSession();
    if (session?.user?.id) {
      storedPreference = await getUserLocale(session.user.id);
    }

    return resolveAppRequestLocale({
      handoff,
      cookie: cookie ?? undefined,
      storedPreference,
      acceptLanguage,
    });
  },
);

export async function resolveRequestAppLocale(): Promise<AppRequestLocale> {
  return resolveRequestAppLocaleCached();
}

/**
 * Product UI locale for domain/services (full marketing catalog).
 */
export async function resolveRequestLocale(): Promise<CaptainLocale> {
  return toCaptainUiLocale(await resolveRequestAppLocale());
}

/** Alias — explicit name for product catalog mapping. */
export async function resolveRequestCaptainUiLocale(): Promise<CaptainLocale> {
  return resolveRequestLocale();
}
