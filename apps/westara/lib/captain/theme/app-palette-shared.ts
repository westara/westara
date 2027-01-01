/**
 * App colour palette (2026-12-21): a choice in Profil, per device,
 * like light / dark. Espresso is today's look and the default; it needs no
 * overrides because `app/globals.css` is written in it. Every other palette
 * re-colours the app through `html[data-palette="…"]` in that stylesheet,
 * with its own surfaces, inks and lines by day and by night.
 *
 * Palette names are proper nouns and stay out of i18n.
 */

export const APP_THEME_PALETTE_IDS = [
  "espresso",
  "chocolate",
  "rose",
  "deep-ocean",
  "graphit",
  "salbei",
] as const;

export type AppThemePaletteId = (typeof APP_THEME_PALETTE_IDS)[number];

/** Today's look; stored for everyone until they pick another. */
export const APP_THEME_PALETTE_DEFAULT: AppThemePaletteId = "espresso";

/**
 * Permanent aliases: Kakaobohne and Blau were renamed Chocolate and Deep
 * Ocean. Old cookies, `data-palette` values and preview links keep working.
 */
export const APP_THEME_PALETTE_ALIASES: Readonly<
  Record<string, AppThemePaletteId>
> = {
  kakaobohne: "chocolate",
  blau: "deep-ocean",
};

export const APP_THEME_PALETTE_COOKIE = "captain_palette";

/** One year, like the light / dark choice. */
export const APP_THEME_PALETTE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export const APP_THEME_PALETTE_NAMES: Record<AppThemePaletteId, string> = {
  espresso: "Espresso",
  chocolate: "Chocolate",
  rose: "Rosé",
  "deep-ocean": "Deep Ocean",
  graphit: "Graphit",
  salbei: "Salbei",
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
    light: ["#F8F4EB", "#FFFDF9", "#201910", "#A9862D"],
    dark: ["#10100E", "#1F1E1C", "#F8FAFC", "#D4AF37"],
  },
  chocolate: {
    light: ["#F2E8D8", "#FFFBF5", "#2B1B10", "#A9862D"],
    dark: ["#1A120D", "#261B14", "#F6EEE3", "#D4AF37"],
  },
  /**
   * Rosé (2026-12-21: a pink palette that fits Kakao and Espresso):
   * blush cream by day, plum cocoa by night, gold stays the action colour.
   */
  rose: {
    light: ["#F6EAE7", "#FFFAF9", "#381C23", "#A9862D"],
    dark: ["#190F14", "#291A21", "#FBEFF1", "#D4AF37"],
  },
  "deep-ocean": {
    light: ["#E8EFF7", "#FAFCFF", "#0A2540", "#A9862D"],
    dark: ["#0B1522", "#142336", "#F3EFE4", "#D4AF37"],
  },
  /** Graphit: Braun, architectural monochrome; gold stays the action colour. */
  graphit: {
    light: ["#F2F2F4", "#FFFFFF", "#0D0D0E", "#A9862D"],
    dark: ["#18191C", "#222428", "#F5F5F6", "#D4AF37"],
  },
  /** Salbei: sage paper by day, deep herb green by night. */
  salbei: {
    light: ["#EDF0E4", "#FAFBF6", "#1E2418", "#A9862D"],
    dark: ["#171B13", "#22271C", "#F1F3E9", "#D4AF37"],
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

function canonicalAppThemePalette(
  value: string | null | undefined,
): AppThemePaletteId | null {
  if (typeof value !== "string") return null;
  if (isAppThemePaletteId(value)) return value;
  return Object.hasOwn(APP_THEME_PALETTE_ALIASES, value)
    ? (APP_THEME_PALETTE_ALIASES[value] ?? null)
    : null;
}

/** Any cookie value (or none) to a palette; unknown values fall back. */
export function parseAppThemePalette(
  value: string | null | undefined,
): AppThemePaletteId {
  const canonical = canonicalAppThemePalette(value);
  return canonical ?? APP_THEME_PALETTE_DEFAULT;
}

/**
 * The `data-palette` value for `<html>`: none for the default, so the
 * stylesheet's own colours apply untouched.
 */
export function appThemePaletteAttribute(
  palette: AppThemePaletteId | string,
): AppThemePaletteId | undefined {
  const canonical = parseAppThemePalette(palette);
  return canonical === APP_THEME_PALETTE_DEFAULT ? undefined : canonical;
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
