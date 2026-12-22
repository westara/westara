import {
  type CaptainThemePreference,
  DEFAULT_THEME_PREFERENCE,
  normalizeCaptainThemePreference,
  resolveCaptainThemeClass,
  resolvePrefersDarkFromClientHint,
  resolveThemeShellSnapshot,
} from "@/lib/captain/theme/theme-preference-shared";

export const CAPTAIN_SIDEBAR_COLLAPSED_COOKIE = "captain-sidebar-collapsed";

export type ShellHtmlSnapshot = {
  themePreference: CaptainThemePreference;
  themeClass: "dark" | "light";
  sidebarCollapsed: "0" | "1" | null;
};

export function resolveShellHtmlSnapshot(args: {
  themeCookie?: string | null;
  themeQuery?: string | null;
  sidebarCookie?: string | null;
  prefersDark: boolean;
}): ShellHtmlSnapshot {
  const theme = resolveThemeShellSnapshot({
    themeCookie: args.themeCookie,
    themeQuery: args.themeQuery,
    prefersDark: args.prefersDark,
  });

  let sidebarCollapsed: "0" | "1" | null = null;
  if (args.sidebarCookie === "1") sidebarCollapsed = "1";
  else if (args.sidebarCookie === "0") sidebarCollapsed = "0";

  return {
    themePreference: theme.themePreference,
    themeClass: theme.themeClass,
    sidebarCollapsed,
  };
}

export { DEFAULT_THEME_PREFERENCE, resolvePrefersDarkFromClientHint };

/** @deprecated Use normalizeCaptainThemePreference from theme-preference-shared */
export function normalizeThemeCookie(
  value: string | null | undefined,
): CaptainThemePreference | null {
  return normalizeCaptainThemePreference(value);
}

/** Keep resolveCaptainThemeClass available for callers that imported from here. */
export { resolveCaptainThemeClass };
