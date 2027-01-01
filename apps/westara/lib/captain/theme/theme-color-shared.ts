import type { AppThemePaletteId } from "@/lib/captain/theme/app-palette-shared";
import type {
  CaptainResolvedTheme,
  CaptainThemePreference,
} from "@/lib/captain/theme/theme-preference-shared";

/** Browser chrome per palette: each theme's `--background` in globals.css. */
export const CAPTAIN_THEME_COLORS: Record<
  AppThemePaletteId,
  Record<CaptainResolvedTheme, string>
> = {
  espresso: { light: "#f8f4eb", dark: "#10100e" },
  chocolate: { light: "#f2e8d8", dark: "#1a120d" },
  rose: { light: "#f6eae7", dark: "#190f14" },
  "deep-ocean": { light: "#e8eff7", dark: "#0b1522" },
  graphit: { light: "#f2f2f4", dark: "#18191c" },
  salbei: { light: "#edf0e4", dark: "#171b13" },
};

/** Marks the client-managed `<meta name="theme-color">` node (never React/Next's SSR tags). */
export const CAPTAIN_THEME_COLOR_META_ATTR = "data-captain-theme-color";

export type CaptainViewportThemeColorEntry =
  | { color: string }
  | { media: string; color: string };

export function resolveCaptainThemeColor(
  resolvedTheme: CaptainResolvedTheme,
  palette: AppThemePaletteId,
): string {
  return CAPTAIN_THEME_COLORS[palette][resolvedTheme];
}

/**
 * Builds Next.js `viewport.themeColor` for SSR.
 * - Explicit `dark`/`light`: single unconditional color so a mismatched OS
 *   `prefers-color-scheme` media tag cannot win in Safari/WebKit.
 * - `system`: paired light + dark media queries in the palette's own page
 *   colours, never marketing Deep Navy `#0A2540`.
 */
export function buildCaptainViewportThemeColor(
  preference: CaptainThemePreference,
  palette: AppThemePaletteId,
): CaptainViewportThemeColorEntry[] {
  const { light, dark } = CAPTAIN_THEME_COLORS[palette];
  if (preference === "dark") return [{ color: dark }];
  if (preference === "light") return [{ color: light }];
  return [
    { media: "(prefers-color-scheme: light)", color: light },
    { media: "(prefers-color-scheme: dark)", color: dark },
  ];
}
