import "server-only";

import type { ResponseCookie } from "next/dist/compiled/@edge-runtime/cookies";
import { headers } from "next/headers";
import type { NextResponse } from "next/server";

import { CAPTAIN_SIDEBAR_COLLAPSED_COOKIE } from "@/lib/captain/theme/shell-html-props-shared";
import {
  appendThemePreferenceSetCookieHeaders,
  CAPTAIN_THEME_COOKIE,
  CAPTAIN_THEME_COOKIE_MAX_AGE,
  type CaptainThemePreference,
  normalizeCaptainThemePreference,
  resolveThemeCookieDomain,
} from "@/lib/captain/theme/theme-preference-shared";

export async function captainThemeCookieOptions(
  theme: CaptainThemePreference,
): Promise<ResponseCookie> {
  const headerStore = await headers();
  const host =
    headerStore.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    headerStore.get("host")?.split(":")[0] ||
    "";
  const domain = resolveThemeCookieDomain(host);
  const proto = headerStore.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const secure = proto === "https" || Boolean(domain);

  return {
    name: CAPTAIN_THEME_COOKIE,
    value: theme,
    path: "/",
    maxAge: CAPTAIN_THEME_COOKIE_MAX_AGE,
    sameSite: "lax",
    ...(domain ? { domain } : {}),
    ...(secure ? { secure: true } : {}),
  };
}

/**
 * Expire host-only shadow + set preference cookie on an API response.
 * Uses headers.append so Next ResponseCookies Map does not drop the clear.
 */
export async function setCaptainThemeCookiesOnResponse(
  response: NextResponse,
  theme: CaptainThemePreference,
): Promise<void> {
  const headerStore = await headers();
  const host =
    headerStore.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    headerStore.get("host")?.split(":")[0] ||
    "";
  const proto = headerStore.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const secure = proto === "https" || Boolean(resolveThemeCookieDomain(host));

  appendThemePreferenceSetCookieHeaders(response.headers, theme, {
    hostname: host,
    secure,
  });
}

export function readCaptainThemeCookie(
  value: string | undefined,
): CaptainThemePreference | null {
  return normalizeCaptainThemePreference(value);
}

const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function captainSidebarCollapsedCookieOptions(
  collapsed: boolean,
): ResponseCookie {
  return {
    name: CAPTAIN_SIDEBAR_COLLAPSED_COOKIE,
    value: collapsed ? "1" : "0",
    path: "/",
    maxAge: SIDEBAR_COOKIE_MAX_AGE,
    sameSite: "lax",
  };
}
