import "server-only";

import { CAPTAIN_LOCALE_REQUEST_HEADER } from "@captain/marketing-shared";
import { headers } from "next/headers";

import { getSession } from "@/lib/auth/session";
import { getUserLocale } from "@/lib/captain/profile/user-settings";
import {
  type AppRequestLocale,
  resolveAppRequestLocale,
  toCaptainUiLocale,
} from "@/lib/i18n/app-request-locale-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { readAppRequestLocaleFromRequestCookies } from "@/lib/i18n/locale-preference";

async function resolveLocaleInputs(): Promise<{
  handoff: string | null;
  cookie?: string;
  storedPreference: CaptainLocale | null;
  acceptLanguage: string | null;
}> {
  const headerStore = await headers();

  let storedPreference: CaptainLocale | null = null;
  const session = await getSession();
  if (session?.user?.id) {
    storedPreference = await getUserLocale(session.user.id);
  }

  return {
    handoff: headerStore.get(CAPTAIN_LOCALE_REQUEST_HEADER),
    cookie: (await readAppRequestLocaleFromRequestCookies()) ?? undefined,
    storedPreference,
    acceptLanguage: headerStore.get("accept-language"),
  };
}

/**
 * Full request locale for next-intl (marketing catalog).
 * Handoff and cookie win. Otherwise this device's Accept-Language wins over
 * the stored profile, so a German phone is not locked to the `en` default.
 */
export async function resolveRequestAppLocale(): Promise<AppRequestLocale> {
  return resolveAppRequestLocale(await resolveLocaleInputs());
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
