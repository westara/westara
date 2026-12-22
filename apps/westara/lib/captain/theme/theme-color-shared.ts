import type {
  CaptainResolvedTheme,
  CaptainThemePreference,
} from "@/lib/captain/theme/theme-preference-shared";

/** Night canvas, hsl(40 6% 6%) — matches .dark --surface-0 / --captain-chrome. */
export const CAPTAIN_THEME_COLOR_DARK = "#10100e";

/** Day paper — matches :root --captain-chrome / day-watch page background. */
export const CAPTAIN_THEME_COLOR_LIGHT = "#faf9f6";

/** Marks the client-managed `<meta name="theme-color">` node (never React/Next's SSR tags). */
export const CAPTAIN_THEME_COLOR_META_ATTR = "data-captain-theme-color";

export type CaptainViewportThemeColorEntry =
  | { color: string }
  | { media: string; color: string };

export function resolveCaptainThemeColor(
  resolvedTheme: CaptainResolvedTheme,
): string {
  return resolvedTheme === "dark"
    ? CAPTAIN_THEME_COLOR_DARK
    : CAPTAIN_THEME_COLOR_LIGHT;
}

/**
 * Builds Next.js `viewport.themeColor` for SSR.
 * - Explicit `dark`/`light`: single unconditional color so a mismatched OS
 *   `prefers-color-scheme` media tag cannot win in Safari/WebKit.
 * - `system`: paired light + dark media queries matching the app's warm room
 *   tokens (`#faf9f6` / `#10100e`) — never marketing Deep Navy `#0A2540`.
 */
export function buildCaptainViewportThemeColor(
  preference: CaptainThemePreference,
): CaptainViewportThemeColorEntry[] {
  if (preference === "dark") {
    return [{ color: CAPTAIN_THEME_COLOR_DARK }];
  }
  if (preference === "light") {
    return [{ color: CAPTAIN_THEME_COLOR_LIGHT }];
  }
  return [
    {
      media: "(prefers-color-scheme: light)",
      color: CAPTAIN_THEME_COLOR_LIGHT,
    },
    {
      media: "(prefers-color-scheme: dark)",
      color: CAPTAIN_THEME_COLOR_DARK,
    },
  ];
}
