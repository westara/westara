import "server-only";

import { CAPTAIN_LOCALE_REQUEST_HEADER } from "@captain/marketing-shared";
import { headers } from "next/headers";

import {
  type AppRequestLocale,
  DEFAULT_APP_REQUEST_LOCALE,
  resolveAppRequestLocale,
} from "@/lib/i18n/app-request-locale-shared";
import { readAppRequestLocaleFromRequestCookies } from "@/lib/i18n/locale-preference";

/**
 * Locale for auth mail and for the row written when an account is created.
 * Handoff → cookie → this request's Accept-Language → en.
 * No stored profile: signup has none yet, and a missing device signal stays en.
 */
export async function resolveAuthEmailLocale(): Promise<AppRequestLocale> {
  try {
    const headerStore = await headers();
    return resolveAppRequestLocale({
      handoff: headerStore.get(CAPTAIN_LOCALE_REQUEST_HEADER),
      cookie: await readAppRequestLocaleFromRequestCookies(),
      acceptLanguage: headerStore.get("accept-language"),
    });
  } catch {
    // Outside a request context (scripts / tests).
    return DEFAULT_APP_REQUEST_LOCALE;
  }
}
