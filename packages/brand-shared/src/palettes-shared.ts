/**
 * Colour palettes for the website and the app (pure data, no DOM).
 *
 * Three layers keep palettes swappable:
 * 1. Palette: the raw values below, per palette and mode.
 * 2. Role: what a value is for (canvas, ink, brand, cta). Stylesheets read
 *    roles as CSS custom properties, never a hex value.
 * 3. Switch: `paletteCss()` writes the properties for one palette. Changing
 *    `WEBSITE_PALETTE` (or the app's palette setting) re-colours everything
 *    that reads the roles.
 *
 * Website roles mirror the live marketing stylesheet: a light canvas with ink
 * text, and dark brand bands with on-brand text, on the same page.
 * Deep Ocean light is the earlier navy website; every marketing page now reads the
 * roles (`apps/marketing-web/styles/phase2.css` and `start.css`).
 * Espresso is an optional website palette on the app's own grounds.
 * Espresso app values mirror `apps/westara/app/globals.css` (oklch rounded to hex);
 * that stylesheet stays authoritative until the app reads these roles.
 *
 * What each colour may mean (gold acts, green reassures, facts stay neutral)
 * is in `.grok/skills/ui-design/kakao-palette.md` §5; Brand Lab's Foundation
 * tab shows the live website palette next to those rules.
 */

export type ColorMode = "light" | "dark";

export const COLOR_MODES = [
  "light",
  "dark",
] as const satisfies readonly ColorMode[];

export type ModePalette<Role extends string> = Readonly<
  Record<ColorMode, Readonly<Record<Role, string>>>
>;

/**
 * Website roles. Canvas group: light sections and their text. Brand group:
 * dark bands and their text. `brand5` is a gradient highlight, never a text
 * ground. Gradients (`heroPanel`, `goldGlow`) are full CSS images.
 *
 * Growth group (2026-12-19): the green accent. It carries a
 * meaning, never decoration: growth, safety, done. Gold stays the only
 * action colour. `growth` is one green in both modes, the app's bright
 * gain green, for every graphic (icons, ticks, lines, bars). On light
 * grounds it only appears as a fill carrying a dark mark (`onGrowth`) or
 * as decoration next to text that says the same; green small text is
 * `growthText`, the app's own gain green per mode.
 */
export const SITE_COLOR_ROLES = [
  "canvas",
  "canvasAlt",
  "canvasDeep",
  "card",
  "line",
  "ink",
  "inkMuted",
  "inkSoft",
  "goldInk",
  "emphasis",
  "brandDeep",
  "brand",
  "brand2",
  "brand3",
  "brand4",
  "brand5",
  "brandLine",
  "onBrand",
  "onBrandMuted",
  "onBrandSoft",
  "onBrandEmphasis",
  "gold",
  "champagne",
  "onChampagne",
  "goldGlow",
  "cta",
  "ctaInk",
  "ctaHover",
  "focus",
  "heroPanel",
  "footer",
  "growth",
  "onGrowth",
  "growthText",
] as const;

export type SiteColorRole = (typeof SITE_COLOR_ROLES)[number];

export const SITE_PALETTES = {
  chocolate: {
    light: {
      canvas: "#FAF4EA",
      canvasAlt: "#F2E8D8",
      canvasDeep: "#E8DCCB",
      card: "#FFFBF5",
      line: "rgba(74, 46, 26, 0.12)",
      ink: "#2B1B10",
      inkMuted: "#5A4636",
      inkSoft: "#6B5644",
      goldInk: "#74560C",
      emphasis: "#4A2E1A",
      brandDeep: "#1F140C",
      brand: "#2B1B10",
      brand2: "#312014",
      brand3: "#382518",
      brand4: "#432D1D",
      brand5: "#5A3A22",
      brandLine: "rgba(246, 238, 227, 0.11)",
      onBrand: "#F6EEE3",
      onBrandMuted: "#C9B8A2",
      onBrandSoft: "#B3A18B",
      onBrandEmphasis: "#E8D0A6",
      gold: "#D4AF37",
      champagne: "#E0C04A",
      onChampagne: "#1A120D",
      goldGlow:
        "radial-gradient(60% 50% at 50% 40%, rgba(212, 175, 55, 0.1), rgba(212, 175, 55, 0) 70%)",
      cta: "#4A2E1A",
      ctaInk: "#FAF4EA",
      ctaHover: "#5C3B23",
      focus: "#2B1B10",
      heroPanel: "linear-gradient(160deg, #5A3A22, #2B1B10 72%)",
      footer: "#1F140C",
      growth: "#49DF80",
      onGrowth: "#2B1B10",
      growthText: "#1F7A4C",
    },
    dark: {
      canvas: "#1A120D",
      canvasAlt: "#21170F",
      canvasDeep: "#261B14",
      card: "#2E2219",
      line: "rgba(246, 238, 227, 0.12)",
      ink: "#F6EEE3",
      inkMuted: "#D2C1AB",
      inkSoft: "#BBA994",
      goldInk: "#E8D28A",
      emphasis: "#E8D0A6",
      brandDeep: "#110B07",
      brand: "#261B14",
      brand2: "#2B1F17",
      brand3: "#31241A",
      brand4: "#3A2B1F",
      brand5: "#4A3626",
      brandLine: "rgba(246, 238, 227, 0.11)",
      onBrand: "#F6EEE3",
      onBrandMuted: "#C9B8A2",
      onBrandSoft: "#B3A18B",
      onBrandEmphasis: "#E8D0A6",
      gold: "#D4AF37",
      champagne: "#E0C04A",
      onChampagne: "#1A120D",
      goldGlow:
        "radial-gradient(60% 50% at 50% 40%, rgba(212, 175, 55, 0.08), rgba(212, 175, 55, 0) 70%)",
      cta: "#E0C04A",
      ctaInk: "#1A120D",
      ctaHover: "#E8CB5C",
      focus: "#E0C04A",
      heroPanel: "linear-gradient(160deg, #3D2A1C, #1F1610 72%)",
      footer: "#110B07",
      growth: "#49DF80",
      onGrowth: "#1A120D",
      growthText: "#49DF80",
    },
  },
  "deep-ocean": {
    light: {
      canvas: "#F3EFE4",
      canvasAlt: "#E9E6DD",
      canvasDeep: "#DCDAD3",
      card: "#FBFAF6",
      line: "rgba(10, 37, 64, 0.12)",
      ink: "#0A2540",
      inkMuted: "#3A4D64",
      inkSoft: "#56677D",
      goldInk: "#7A600F",
      emphasis: "#0A2540",
      brandDeep: "#051629",
      brand: "#0A2540",
      brand2: "#0C2A48",
      brand3: "#0F2F50",
      brand4: "#133759",
      brand5: "#1A4169",
      brandLine: "rgba(243, 239, 228, 0.11)",
      onBrand: "#F3EFE4",
      onBrandMuted: "rgba(243, 239, 228, 0.76)",
      onBrandSoft: "rgba(243, 239, 228, 0.6)",
      onBrandEmphasis: "#E6DCC4",
      gold: "#D4AF37",
      champagne: "#E0C04A",
      onChampagne: "#0A2540",
      goldGlow:
        "radial-gradient(60% 50% at 50% 40%, rgba(212, 175, 55, 0.1), rgba(212, 175, 55, 0) 70%)",
      cta: "#0A2540",
      ctaInk: "#F3EFE4",
      ctaHover: "#12355B",
      focus: "#0A2540",
      heroPanel: "linear-gradient(160deg, #0D2E50, #0A2540 55%, #071D33)",
      footer: "#051629",
      growth: "#49DF80",
      onGrowth: "#0A2540",
      growthText: "#1F7A4C",
    },
    dark: {
      canvas: "#071523",
      canvasAlt: "#0C1E33",
      canvasDeep: "#0F2238",
      card: "#132741",
      line: "rgba(243, 239, 228, 0.1)",
      ink: "#F3EFE4",
      inkMuted: "#C3CCD7",
      inkSoft: "#A9B6C6",
      goldInk: "#E8D28A",
      emphasis: "#E6DCC4",
      brandDeep: "#051629",
      brand: "#0A2540",
      brand2: "#0C2A48",
      brand3: "#0F2F50",
      brand4: "#133759",
      brand5: "#1A4169",
      brandLine: "rgba(243, 239, 228, 0.11)",
      onBrand: "#F3EFE4",
      onBrandMuted: "rgba(243, 239, 228, 0.76)",
      onBrandSoft: "rgba(243, 239, 228, 0.6)",
      onBrandEmphasis: "#E6DCC4",
      gold: "#D4AF37",
      champagne: "#E0C04A",
      onChampagne: "#0A2540",
      goldGlow:
        "radial-gradient(60% 50% at 50% 40%, rgba(212, 175, 55, 0.08), rgba(212, 175, 55, 0) 70%)",
      cta: "#E0C04A",
      ctaInk: "#0A2540",
      ctaHover: "#E8CB5C",
      focus: "#E0C04A",
      heroPanel: "linear-gradient(160deg, #16304F, #0C1E33 70%)",
      footer: "#051629",
      growth: "#49DF80",
      onGrowth: "#071523",
      growthText: "#49DF80",
    },
  },
  /** Optional: the app's own grounds (linen, #10100E). Kept for later. */
  espresso: {
    light: {
      canvas: "#FDFAF4",
      canvasAlt: "#F5F0E6",
      canvasDeep: "#ECE6DB",
      card: "#FFFDF9",
      line: "rgba(32, 25, 16, 0.12)",
      ink: "#201910",
      inkMuted: "#4A4239",
      inkSoft: "#6A6257",
      goldInk: "#806620",
      emphasis: "#322718",
      brandDeep: "#10100E",
      brand: "#1C1B18",
      brand2: "#22201D",
      brand3: "#282622",
      brand4: "#312F2B",
      brand5: "#413E3A",
      brandLine: "rgba(248, 250, 252, 0.11)",
      onBrand: "#F8FAFC",
      onBrandMuted: "#CFC9BF",
      onBrandSoft: "#A39C92",
      onBrandEmphasis: "#E6DCC4",
      gold: "#D4AF37",
      champagne: "#E0C04A",
      onChampagne: "#0A2540",
      goldGlow:
        "radial-gradient(60% 50% at 50% 40%, rgba(212, 175, 55, 0.1), rgba(212, 175, 55, 0) 70%)",
      cta: "#322718",
      ctaInk: "#FDFAF4",
      ctaHover: "#45372A",
      focus: "#201910",
      heroPanel: "linear-gradient(160deg, #2A2621, #10100E 70%)",
      footer: "#10100E",
      growth: "#49DF80",
      onGrowth: "#201910",
      growthText: "#1F7A4C",
    },
    dark: {
      canvas: "#10100E",
      canvasAlt: "#171614",
      canvasDeep: "#1C1B18",
      card: "#312F2B",
      line: "rgba(248, 250, 252, 0.12)",
      ink: "#F8FAFC",
      inkMuted: "#CFC9BF",
      inkSoft: "#A39C92",
      goldInk: "#D4AF37",
      emphasis: "#E6DCC4",
      brandDeep: "#0B0B0A",
      brand: "#1C1B18",
      brand2: "#22201D",
      brand3: "#282622",
      brand4: "#312F2B",
      brand5: "#413E3A",
      brandLine: "rgba(248, 250, 252, 0.11)",
      onBrand: "#F8FAFC",
      onBrandMuted: "#CFC9BF",
      onBrandSoft: "#A39C92",
      onBrandEmphasis: "#E6DCC4",
      gold: "#D4AF37",
      champagne: "#E0C04A",
      onChampagne: "#0A2540",
      goldGlow:
        "radial-gradient(60% 50% at 50% 40%, rgba(212, 175, 55, 0.08), rgba(212, 175, 55, 0) 70%)",
      cta: "#E0C04A",
      ctaInk: "#0A2540",
      ctaHover: "#E8CB5C",
      focus: "#E0C04A",
      heroPanel: "linear-gradient(160deg, #26231F, #161513 70%)",
      footer: "#0B0B0A",
      growth: "#49DF80",
      onGrowth: "#10100E",
      growthText: "#49DF80",
    },
  },
} as const satisfies Readonly<Record<string, ModePalette<SiteColorRole>>>;

export type SitePaletteId = keyof typeof SITE_PALETTES;

/**
 * The website's palette (2026-12-18). Every marketing page follows
 * this value (Phase2Frame writes it; moved 2026-12-19).
 */
export const WEBSITE_PALETTE: SitePaletteId = "chocolate";

/**
 * App roles, named like the app's own custom properties. `positive` and
 * `negative` are gains and losses: the app's `--loss-muted` and, by night,
 * `--captain-positive-text`; by day the gain green is #1F7A4C, because the
 * app's own (hsl 142 76% 32%) sits near 4:1 on cream. They mean the same in
 * every palette.
 */
export const APP_COLOR_ROLES = [
  "background",
  "card",
  "foreground",
  "mutedForeground",
  "ink2",
  "border",
  "gold",
  "goldText",
  "champagne",
  "onChampagne",
  "positive",
  "negative",
] as const;

export type AppColorRole = (typeof APP_COLOR_ROLES)[number];

export const APP_PALETTES = {
  espresso: {
    light: {
      background: "#F8F4EB",
      card: "#FFFDF9",
      foreground: "#201910",
      mutedForeground: "#6A6257",
      ink2: "#696258",
      border: "#E3DDD3",
      gold: "#A9862D",
      goldText: "#806620",
      champagne: "#E0C04A",
      onChampagne: "#0A2540",
      positive: "#1F7A4C",
      negative: "#9A4A3C",
    },
    dark: {
      background: "#10100E",
      card: "#312F2B",
      foreground: "#F8FAFC",
      mutedForeground: "#A1A1A1",
      ink2: "#A39C92",
      border: "#5F5645",
      gold: "#D4AF37",
      goldText: "#D4AF37",
      champagne: "#E0C04A",
      onChampagne: "#0A2540",
      positive: "#49DF80",
      negative: "#D99A94",
    },
  },
  "deep-ocean": {
    light: {
      background: "#FAF8F4",
      card: "#FFFFFF",
      foreground: "#0A2540",
      mutedForeground: "#44566C",
      ink2: "#5B6B7F",
      border: "#E4DFD5",
      gold: "#A9862D",
      goldText: "#7A5C0C",
      champagne: "#E0C04A",
      onChampagne: "#0A2540",
      positive: "#1F7A4C",
      negative: "#9A4A3C",
    },
    dark: {
      background: "#071523",
      card: "#132741",
      foreground: "#F3EFE4",
      mutedForeground: "#A9B6C6",
      ink2: "#8E9CB0",
      border: "#33475F",
      gold: "#D4AF37",
      goldText: "#E0C04A",
      champagne: "#E0C04A",
      onChampagne: "#0A2540",
      positive: "#49DF80",
      negative: "#D99A94",
    },
  },
  /** Mirrors `html[data-palette="graphit"]` in `apps/westara/app/globals.css`. */
  graphit: {
    light: {
      background: "#FAFAFA",
      card: "#FFFFFF",
      foreground: "#0D0D0E",
      mutedForeground: "#5F6368",
      ink2: "#6B6F75",
      border: "#E6E6E8",
      gold: "#A9862D",
      goldText: "#7A5C0C",
      champagne: "#E0C04A",
      onChampagne: "#0A2540",
      positive: "#1F7A4C",
      negative: "#9A4A3C",
    },
    dark: {
      background: "#0F0F10",
      card: "#222325",
      foreground: "#F5F5F6",
      mutedForeground: "#9A9AA0",
      ink2: "#8E8E94",
      border: "#3A3B40",
      gold: "#D4AF37",
      goldText: "#E0C04A",
      champagne: "#E0C04A",
      onChampagne: "#0A2540",
      positive: "#49DF80",
      negative: "#D99A94",
    },
  },
} as const satisfies Readonly<Record<string, ModePalette<AppColorRole>>>;

export type AppPaletteId = keyof typeof APP_PALETTES;

/**
 * Espresso is the app's default. Chocolate is the main palette of the brand
 * and the website (`WEBSITE_PALETTE`).
 */
export const APP_PALETTE_DEFAULT: AppPaletteId = "espresso";

/** True for a website palette's id; anything else (any user input) is false. */
export function isSitePaletteId(value: unknown): value is SitePaletteId {
  return (
    typeof value === "string" && Object.keys(SITE_PALETTES).includes(value)
  );
}

/**
 * Permanent aliases for ids renamed on 2026-12-30: Kakaobohne is Chocolate,
 * Blau is Deep Ocean. Old preview links keep working.
 */
const SITE_PALETTE_ALIASES: Readonly<Record<string, SitePaletteId>> = {
  kakaobohne: "chocolate",
  blau: "deep-ocean",
};

/** A website palette id from a URL (canonical or alias), or null. */
export function parseSitePaletteId(value: unknown): SitePaletteId | null {
  if (typeof value !== "string") return null;
  if (isSitePaletteId(value)) return value;
  return Object.hasOwn(SITE_PALETTE_ALIASES, value)
    ? (SITE_PALETTE_ALIASES[value] ?? null)
    : null;
}

/** True for an app palette's id; anything else (any user input) is false. */
export function isAppPaletteId(value: unknown): value is AppPaletteId {
  return typeof value === "string" && Object.keys(APP_PALETTES).includes(value);
}

/**
 * An app palette id from a URL, or null. `kakao` is the earlier id of
 * `espresso` and `blau` of `deep-ocean`; shared preview links (`/?app=kakao`) keep working.
 */
export function parseAppPaletteId(value: unknown): AppPaletteId | null {
  if (value === "kakao") return "espresso";
  if (value === "blau") return "deep-ocean";
  return isAppPaletteId(value) ? value : null;
}

/** `canvasAlt` → `canvas-alt`, `brand2` → `brand-2`, `ink2` → `ink-2`. */
export function colorRoleToCssName(role: string): string {
  return role.replace(/([a-z])([A-Z0-9])/g, "$1-$2").toLowerCase();
}

/** Custom property name for a role, e.g. `--site-canvas-alt`; no prefix gives `--canvas-alt`. */
export function colorRoleVariable(prefix: string, role: string): string {
  const name = colorRoleToCssName(role);
  return prefix ? `--${prefix}-${name}` : `--${name}`;
}

/** Declarations for one mode, in role order: `--site-canvas:#FAF4EA;…`. */
export function paletteCssDeclarations(
  prefix: string,
  roles: Readonly<Record<string, string>>,
): string {
  return Object.entries(roles)
    .map(([role, value]) => `${colorRoleVariable(prefix, role)}:${value};`)
    .join("");
}

export type PaletteCssOptions = {
  /** Custom-property prefix, e.g. `site` for `--site-canvas`. Empty for bare names. */
  prefix: string;
  palette: ModePalette<string>;
  /** One selector for the scope, e.g. `:root` or `.landing`. */
  selector?: string;
  /** Explicit dark scope. Defaults to `<selector>[data-mode="dark"]`. */
  darkSelector?: string;
  /** Follow the system setting unless the scope says `data-mode="light"`. */
  followSystem?: boolean;
};

/**
 * CSS for one palette: light by default, dark by explicit switch and (unless
 * turned off) by the system setting.
 */
export function paletteCss({
  prefix,
  palette,
  selector = ":root",
  darkSelector = `${selector}[data-mode="dark"]`,
  followSystem = true,
}: PaletteCssOptions): string {
  const light = paletteCssDeclarations(prefix, palette.light);
  const dark = paletteCssDeclarations(prefix, palette.dark);
  const parts = [`${selector}{${light}}`];
  if (followSystem) {
    parts.push(
      `@media (prefers-color-scheme: dark){${selector}:not([data-mode="light"]){${dark}}}`,
    );
  }
  parts.push(`${darkSelector}{${dark}}`);
  return parts.join("\n");
}

/** The website palette as CSS (`--site-*`). */
export function sitePaletteCss(
  id: SitePaletteId = WEBSITE_PALETTE,
  options: Omit<PaletteCssOptions, "prefix" | "palette"> = {},
): string {
  return paletteCss({ prefix: "site", palette: SITE_PALETTES[id], ...options });
}
