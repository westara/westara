import { describe, expect, it } from "vitest";

import {
  contrastRatio,
  WCAG_AA_LARGE_TEXT,
  WCAG_AA_NORMAL_TEXT,
} from "./contrast-shared";
import {
  APP_COLOR_ROLES,
  APP_PALETTE_DEFAULT,
  APP_PALETTES,
  COLOR_MODES,
  colorRoleToCssName,
  colorRoleVariable,
  isAppPaletteId,
  isSitePaletteId,
  paletteCss,
  paletteCssDeclarations,
  parseAppPaletteId,
  parseSitePaletteId,
  SITE_COLOR_ROLES,
  SITE_PALETTES,
  sitePaletteCss,
  WEBSITE_PALETTE,
} from "./palettes-shared";

/** An opaque hex for `color` painted on `ground` (rgba is composited). */
function opaque(color: string, ground: string): string {
  if (color.startsWith("#")) return color;
  const match = color.match(/^rgba\(([^)]+)\)$/);
  if (!match?.[1]) throw new Error(`Not a text colour: ${color}`);
  const [r, g, b, a] = match[1].split(",").map((part) => Number(part.trim()));
  const base = opaque(ground, "#000000");
  const channels = [r, g, b].map((value, i) => {
    const under = Number.parseInt(base.slice(1 + i * 2, 3 + i * 2), 16);
    return Math.round((value ?? 0) * (a ?? 1) + under * (1 - (a ?? 1)));
  });
  return `#${channels.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

function ratio(foreground: string, ground: string): number {
  const solidGround = opaque(ground, "#000000");
  return contrastRatio(opaque(foreground, solidGround), solidGround);
}

const CSS_VALUE =
  /^(#[0-9A-F]{6}|rgba\([^)]+\)|(linear|radial)-gradient\(.+\))$/;

/** Text on its ground. `brand5` is a gradient highlight, so it is not a ground. */
const SITE_TEXT_PAIRS = [
  ["ink", "canvas", WCAG_AA_NORMAL_TEXT],
  ["ink", "canvasAlt", WCAG_AA_NORMAL_TEXT],
  ["ink", "card", WCAG_AA_NORMAL_TEXT],
  ["inkMuted", "canvas", WCAG_AA_NORMAL_TEXT],
  ["inkMuted", "canvasAlt", WCAG_AA_NORMAL_TEXT],
  ["inkMuted", "card", WCAG_AA_NORMAL_TEXT],
  ["inkSoft", "canvas", WCAG_AA_NORMAL_TEXT],
  ["inkSoft", "canvasAlt", WCAG_AA_NORMAL_TEXT],
  ["inkSoft", "card", WCAG_AA_NORMAL_TEXT],
  ["goldInk", "canvas", WCAG_AA_NORMAL_TEXT],
  ["goldInk", "card", WCAG_AA_NORMAL_TEXT],
  ["onBrand", "brand", WCAG_AA_NORMAL_TEXT],
  ["onBrandMuted", "brand", WCAG_AA_NORMAL_TEXT],
  ["onBrandSoft", "brand", WCAG_AA_NORMAL_TEXT],
  ["onBrandSoft", "brand3", WCAG_AA_NORMAL_TEXT],
  ["onBrand", "brandDeep", WCAG_AA_NORMAL_TEXT],
  ["onBrandSoft", "brandDeep", WCAG_AA_NORMAL_TEXT],
  ["onBrandEmphasis", "brand", WCAG_AA_NORMAL_TEXT],
  ["onBrand", "footer", WCAG_AA_NORMAL_TEXT],
  ["ctaInk", "cta", WCAG_AA_NORMAL_TEXT],
  ["onChampagne", "champagne", WCAG_AA_NORMAL_TEXT],
  // Large italic headline accent and the focus ring: 3:1.
  ["emphasis", "canvas", WCAG_AA_LARGE_TEXT],
  ["focus", "canvas", WCAG_AA_LARGE_TEXT],
  // The green accent. Ticks and lines on the dark bands: 3:1. On light
  // grounds green only appears as a fill whose mark carries the meaning
  // (mark on the fill: 3:1). Green small text: AA.
  ["growth", "brand", WCAG_AA_LARGE_TEXT],
  ["growth", "brandDeep", WCAG_AA_LARGE_TEXT],
  ["onGrowth", "growth", WCAG_AA_LARGE_TEXT],
  ["growthText", "canvas", WCAG_AA_NORMAL_TEXT],
  ["growthText", "card", WCAG_AA_NORMAL_TEXT],
] as const;

const APP_TEXT_PAIRS = [
  ["foreground", "background", WCAG_AA_NORMAL_TEXT],
  ["foreground", "card", WCAG_AA_NORMAL_TEXT],
  ["mutedForeground", "background", WCAG_AA_NORMAL_TEXT],
  ["mutedForeground", "card", WCAG_AA_NORMAL_TEXT],
  ["positive", "background", WCAG_AA_NORMAL_TEXT],
  ["positive", "card", WCAG_AA_NORMAL_TEXT],
  ["negative", "background", WCAG_AA_NORMAL_TEXT],
  ["negative", "card", WCAG_AA_NORMAL_TEXT],
  ["ink2", "background", WCAG_AA_NORMAL_TEXT],
  ["ink2", "card", WCAG_AA_NORMAL_TEXT],
  ["goldText", "background", WCAG_AA_NORMAL_TEXT],
  ["goldText", "card", WCAG_AA_NORMAL_TEXT],
  ["onChampagne", "champagne", WCAG_AA_NORMAL_TEXT],
  // Gold figures and chart strokes are graphics: 3:1.
  ["gold", "card", WCAG_AA_LARGE_TEXT],
] as const;

describe("website palettes", () => {
  const ids = Object.keys(SITE_PALETTES) as (keyof typeof SITE_PALETTES)[];

  it("the website palette is a defined palette", () => {
    expect(ids).toContain(WEBSITE_PALETTE);
  });

  it.each(ids)("%s sets every role in both modes", (id) => {
    for (const mode of COLOR_MODES) {
      const roles = SITE_PALETTES[id][mode];
      expect(Object.keys(roles)).toEqual([...SITE_COLOR_ROLES]);
      for (const value of Object.values(roles)) {
        expect(value).toMatch(CSS_VALUE);
      }
    }
  });

  it.each(ids)("%s keeps every text pair at WCAG AA", (id) => {
    const misses: string[] = [];
    for (const mode of COLOR_MODES) {
      const roles = SITE_PALETTES[id][mode];
      for (const [text, ground, floor] of SITE_TEXT_PAIRS) {
        const value = ratio(roles[text], roles[ground]);
        if (value < floor) {
          misses.push(`${mode} ${text} on ${ground}: ${value.toFixed(2)}`);
        }
      }
    }
    expect(misses).toEqual([]);
  });
});

describe("app palettes", () => {
  const ids = Object.keys(APP_PALETTES) as (keyof typeof APP_PALETTES)[];

  it("the app's default is Espresso, on its own day and night grounds", () => {
    expect(APP_PALETTE_DEFAULT).toBe("espresso");
    expect(APP_PALETTES.espresso.light.background).toBe("#F8F4EB");
    expect(APP_PALETTES.espresso.dark.background).toBe("#10100E");
  });

  it.each(ids)("%s sets every role in both modes", (id) => {
    for (const mode of COLOR_MODES) {
      expect(Object.keys(APP_PALETTES[id][mode])).toEqual([...APP_COLOR_ROLES]);
    }
  });

  it.each(ids)("%s keeps every text pair at WCAG AA", (id) => {
    const misses: string[] = [];
    for (const mode of COLOR_MODES) {
      const roles = APP_PALETTES[id][mode];
      for (const [text, ground, floor] of APP_TEXT_PAIRS) {
        const value = ratio(roles[text], roles[ground]);
        if (value < floor) {
          misses.push(`${mode} ${text} on ${ground}: ${value.toFixed(2)}`);
        }
      }
    }
    expect(misses).toEqual([]);
  });
});

describe("palette CSS", () => {
  it("names roles in kebab case", () => {
    expect(colorRoleToCssName("canvasAlt")).toBe("canvas-alt");
    expect(colorRoleToCssName("brand2")).toBe("brand-2");
    expect(colorRoleToCssName("onBrandMuted")).toBe("on-brand-muted");
    expect(colorRoleToCssName("mutedForeground")).toBe("muted-foreground");
    expect(colorRoleVariable("site", "goldInk")).toBe("--site-gold-ink");
    expect(colorRoleVariable("", "ink2")).toBe("--ink-2");
  });

  it("writes declarations in role order", () => {
    expect(
      paletteCssDeclarations("site", {
        canvas: "#FAF4EA",
        inkMuted: "#5A4636",
      }),
    ).toBe("--site-canvas:#FAF4EA;--site-ink-muted:#5A4636;");
  });

  it("follows the system and honours an explicit mode", () => {
    const css = paletteCss({
      prefix: "x",
      palette: { light: { canvas: "#FFFFFF" }, dark: { canvas: "#000000" } },
      selector: ".page",
    });
    expect(css).toBe(
      [
        ".page{--x-canvas:#FFFFFF;}",
        '@media (prefers-color-scheme: dark){.page:not([data-mode="light"]){--x-canvas:#000000;}}',
        '.page[data-mode="dark"]{--x-canvas:#000000;}',
      ].join("\n"),
    );
  });

  it("can drop the system rule and use the app's dark scope", () => {
    const css = paletteCss({
      prefix: "",
      palette: { light: { card: "#FFFDF9" }, dark: { card: "#312F2B" } },
      darkSelector: ".dark",
      followSystem: false,
    });
    expect(css).toBe(":root{--card:#FFFDF9;}\n.dark{--card:#312F2B;}");
  });

  it("switches the whole site by palette id", () => {
    const chocolate = sitePaletteCss("chocolate");
    const deepOcean = sitePaletteCss("deep-ocean");
    expect(chocolate).toContain("--site-canvas:#FAF4EA;");
    expect(deepOcean).toContain("--site-canvas:#F3EFE4;");
    expect(sitePaletteCss()).toBe(sitePaletteCss(WEBSITE_PALETTE));
    for (const role of SITE_COLOR_ROLES) {
      expect(chocolate).toContain(`${colorRoleVariable("site", role)}:`);
    }
  });
});

describe("palette ids from user input", () => {
  it("accepts only the palettes that exist", () => {
    expect(isSitePaletteId("chocolate")).toBe(true);
    expect(isSitePaletteId("deep-ocean")).toBe(true);
    expect(isSitePaletteId("espresso")).toBe(true);
    expect(isAppPaletteId("espresso")).toBe(true);
    expect(isAppPaletteId("deep-ocean")).toBe(true);
    expect(isAppPaletteId("graphit")).toBe(true);
  });

  it("keeps the old ids as permanent aliases (2026-12-30)", () => {
    expect(parseSitePaletteId("chocolate")).toBe("chocolate");
    expect(parseSitePaletteId("deep-ocean")).toBe("deep-ocean");
    expect(parseSitePaletteId("kakaobohne")).toBe("chocolate");
    expect(parseSitePaletteId("blau")).toBe("deep-ocean");
    expect(parseSitePaletteId("toString")).toBeNull();
    expect(parseAppPaletteId("kakao")).toBe("espresso");
    expect(parseAppPaletteId("blau")).toBe("deep-ocean");
    expect(parseAppPaletteId("deep-ocean")).toBe("deep-ocean");
    // Chocolate is a website palette only, not an app palette here.
    expect(parseAppPaletteId("kakaobohne")).toBeNull();
    expect(parseAppPaletteId("chocolate")).toBeNull();
  });

  it("refuses everything else, prototype names included", () => {
    for (const value of [
      "",
      "Blau",
      "kakao ",
      "toString",
      "__proto__",
      1,
      null,
      undefined,
    ]) {
      expect(isSitePaletteId(value)).toBe(false);
      expect(isAppPaletteId(value)).toBe(false);
      expect(parseAppPaletteId(value)).toBeNull();
    }
    expect(isAppPaletteId("kakao")).toBe(false);
    expect(isSitePaletteId("kakao")).toBe(false);
  });

  it("reads the earlier app id `kakao` as Espresso", () => {
    expect(parseAppPaletteId("kakao")).toBe("espresso");
    for (const id of Object.keys(APP_PALETTES)) {
      expect(parseAppPaletteId(id)).toBe(id);
    }
  });
});

describe("the green accent", () => {
  it("is one green in both modes and every palette: the app's gain green", () => {
    const ids = Object.keys(SITE_PALETTES) as (keyof typeof SITE_PALETTES)[];
    const greens = new Set(
      ids.flatMap((id) =>
        COLOR_MODES.map((mode) => SITE_PALETTES[id][mode].growth),
      ),
    );
    // The bright green was preferred; light mode uses it too.
    expect([...greens]).toEqual([APP_PALETTES.espresso.dark.positive]);
  });

  it("green small text is the app's own gain green", () => {
    for (const id of Object.keys(
      SITE_PALETTES,
    ) as (keyof typeof SITE_PALETTES)[]) {
      for (const mode of COLOR_MODES) {
        expect(SITE_PALETTES[id][mode].growthText).toBe(
          APP_PALETTES.espresso[mode].positive,
        );
      }
    }
  });
});
