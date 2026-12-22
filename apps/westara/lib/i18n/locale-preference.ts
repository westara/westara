import "server-only";

import {
  appendLocalePreferenceSetCookieHeaders,
  lastValidLocaleCookieValue,
  resolveLocaleCookieDomain,
} from "@captain/marketing-shared";
import type { ResponseCookie } from "next/dist/compiled/@edge-runtime/cookies";
import { cookies, headers } from "next/headers";
import type { NextResponse } from "next/server";

import {
  type AppRequestLocale,
  normalizeAppRequestLocale,
} from "@/lib/i18n/app-request-locale-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import {
  CAPTAIN_LOCALE_COOKIE,
  CAPTAIN_LOCALE_COOKIE_MAX_AGE,
  readCaptainLocaleCookie,
} from "@/lib/i18n/locale-preference-shared";

/** Last valid locale cookie. Host-only must not shadow Domain=.westara.io. */
async function readLocaleCookieRaw(): Promise<string | undefined> {
  const cookieStore = await cookies();
  const all = cookieStore.getAll(CAPTAIN_LOCALE_COOKIE);
  return (
    lastValidLocaleCookieValue(all.map((entry) => entry.value)) ??
    cookieStore.get(CAPTAIN_LOCALE_COOKIE)?.value
  );
}

/** Product locale from cookie (ignores marketing-only codes). */
export async function readCaptainLocaleFromRequestCookies(): Promise<CaptainLocale | null> {
  return readCaptainLocaleCookie(await readLocaleCookieRaw());
}

/** Any marketing locale from cookie (auth funnel continuity with www). */
export async function readAppRequestLocaleFromRequestCookies(): Promise<AppRequestLocale | null> {
  return normalizeAppRequestLocale(await readLocaleCookieRaw());
}

/**
 * Expire a host-only shadow and set the parent-domain locale cookie.
 * A host-only write would hide `Domain=.westara.io` on the next request.
 */
export async function setCaptainLocaleCookiesOnResponse(
  response: NextResponse,
  locale: AppRequestLocale | CaptainLocale,
): Promise<void> {
  const headerStore = await headers();
  const host =
    headerStore.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    headerStore.get("host")?.split(":")[0] ||
    "";
  const domain = resolveLocaleCookieDomain(host);
  const proto = headerStore.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const secure = proto === "https" || Boolean(domain);

  appendLocalePreferenceSetCookieHeaders(response.headers, locale, {
    hostname: host,
    secure,
  });
}

export function captainLocaleCookieOptions(
  locale: AppRequestLocale | CaptainLocale,
): ResponseCookie {
  return {
    name: CAPTAIN_LOCALE_COOKIE,
    value: locale,
    path: "/",
    maxAge: CAPTAIN_LOCALE_COOKIE_MAX_AGE,
    sameSite: "lax",
  };
}
