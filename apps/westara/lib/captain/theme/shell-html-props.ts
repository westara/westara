import "server-only";

import { cookies, headers } from "next/headers";

import {
  APP_THEME_PALETTE_COOKIE,
  parseAppThemePalette,
} from "@/lib/captain/theme/app-palette-shared";
import {
  CAPTAIN_SIDEBAR_COLLAPSED_COOKIE,
  resolvePrefersDarkFromClientHint,
  resolveShellHtmlSnapshot,
} from "@/lib/captain/theme/shell-html-props-shared";
import {
  CAPTAIN_THEME_COOKIE,
  CAPTAIN_THEME_REQUEST_HEADER,
  lastValidThemeCookieValue,
} from "@/lib/captain/theme/theme-preference-shared";

/** Last cookie wins when host-only + Domain both appear (RequestCookies Map is last-write). */
function readThemeCookieValue(
  cookieStore: Awaited<ReturnType<typeof cookies>>,
): string | undefined {
  const all = cookieStore.getAll?.(CAPTAIN_THEME_COOKIE);
  if (all && all.length > 0) {
    return (
      lastValidThemeCookieValue(all.map((entry) => entry.value)) ??
      cookieStore.get(CAPTAIN_THEME_COOKIE)?.value
    );
  }
  return cookieStore.get(CAPTAIN_THEME_COOKIE)?.value;
}

export async function getShellHtmlSnapshot() {
  const cookieStore = await cookies();
  const headerStore = await headers();

  // Cookie or ?theme= only. No browser choice → system (this device's OS).
  // Do not paint `user_settings.theme` here. That column defaulted to `dark`,
  // so a light phone turned night mode on the first signed-in load.
  const themeCookie = readThemeCookieValue(cookieStore);
  const themeQuery = headerStore.get(CAPTAIN_THEME_REQUEST_HEADER);

  return {
    ...resolveShellHtmlSnapshot({
      themeCookie,
      themeQuery,
      sidebarCookie: cookieStore.get(CAPTAIN_SIDEBAR_COLLAPSED_COOKIE)?.value,
      prefersDark: resolvePrefersDarkFromClientHint(
        headerStore.get("sec-ch-prefers-color-scheme"),
      ),
    }),
    /** Colour palette (Profil, per device); Espresso when none was picked. */
    palette: parseAppThemePalette(
      cookieStore.get(APP_THEME_PALETTE_COOKIE)?.value,
    ),
  };
}
