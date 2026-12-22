/**
 * App colour palette (2026-12-21): a choice in Profil, per device,
 * like light / dark. Espresso is today's look and the default; it needs no
 * overrides because `app/globals.css` is written in it. Every other palette
 * re-colours the app through `html[data-palette="…"]` in that stylesheet:
 * by night it sets the one ink hue every surface derives from, by day the
 * cream, ink and lines.
 *
 * Palette names are proper nouns and stay out of i18n.
 */

export const APP_THEME_PALETTE_IDS = [
  "espresso",
  "kakaobohne",
  "rose",
  "blau",
  "graphit",
] as const;

export type AppThemePaletteId = (typeof APP_THEME_PALETTE_IDS)[number];

/** Today's look; stored for everyone until they pick another. */
export const APP_THEME_PALETTE_DEFAULT: AppThemePaletteId = "espresso";

export const APP_THEME_PALETTE_COOKIE = "captain_palette";

/** One year, like the light / dark choice. */
export const APP_THEME_PALETTE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export const APP_THEME_PALETTE_NAMES: Record<AppThemePaletteId, string> = {
  espresso: "Espresso",
  kakaobohne: "Kakaobohne",
  rose: "Rosé",
  blau: "Blau",
  graphit: "Graphit",
};

/**
 * What a palette looks like in the picker: page, card, ink and gold, by
 * day and by night. Mirrors the overrides in `app/globals.css`.
 */
export const APP_THEME_PALETTE_SWATCHES: Record<
  AppThemePaletteId,
  Record<"light" | "dark", readonly [string, string, string, string]>
> = {
  espresso: {
    light: ["#FDFAF4", "#FFFDF9", "#201910", "#A9862D"],
    dark: ["#10100E", "#262422", "#F8FAFC", "#D4AF37"],
  },
  kakaobohne: {
    light: ["#FAF4EA", "#FFFBF5", "#2B1B10", "#A9862D"],
    dark: ["#1A120D", "#2E2219", "#F6EEE3", "#D4AF37"],
  },
  /**
   * Rosé (2026-12-21: a pink palette that fits Kakao and Espresso):
   * blush cream by day, plum cocoa by night, gold stays the action colour.
   */
  rose: {
    light: ["#FCF3F2", "#FFFAF9", "#3A1F27", "#A9862D"],
    dark: ["#120C0D", "#2C1F23", "#FBEFF1", "#D4AF37"],
  },
  blau: {
    light: ["#FAF8F4", "#FFFFFF", "#0A2540", "#A9862D"],
    dark: ["#071523", "#132741", "#F3EFE4", "#D4AF37"],
  },
  /** Graphit: the Grok-like monochrome look; gold stays the action colour. */
  graphit: {
    light: ["#FAFAFA", "#FFFFFF", "#0D0D0E", "#A9862D"],
    dark: ["#0F0F10", "#222325", "#F5F5F6", "#D4AF37"],
  },
};

export function isAppThemePaletteId(
  value: unknown,
): value is AppThemePaletteId {
  return (
    typeof value === "string" &&
    (APP_THEME_PALETTE_IDS as readonly string[]).includes(value)
  );
}

/** Any cookie value (or none) to a palette; unknown values fall back. */
export function parseAppThemePalette(
  value: string | null | undefined,
): AppThemePaletteId {
  return isAppThemePaletteId(value) ? value : APP_THEME_PALETTE_DEFAULT;
}

/**
 * The `data-palette` value for `<html>`: none for the default, so the
 * stylesheet's own colours apply untouched.
 */
export function appThemePaletteAttribute(
  palette: AppThemePaletteId,
): AppThemePaletteId | undefined {
  return palette === APP_THEME_PALETTE_DEFAULT ? undefined : palette;
}

/** `document.cookie` string that remembers a palette on this device. */
export function buildAppThemePaletteCookie(
  palette: AppThemePaletteId,
  secure: boolean,
): string {
  return [
    `${APP_THEME_PALETTE_COOKIE}=${palette}`,
    "Path=/",
    `Max-Age=${APP_THEME_PALETTE_COOKIE_MAX_AGE}`,
    "SameSite=Lax",
    secure ? "Secure" : null,
  ]
    .filter(Boolean)
    .join("; ");
}
