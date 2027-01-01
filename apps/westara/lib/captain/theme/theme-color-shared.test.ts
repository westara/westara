import { WESTARA_BRAND } from "@captain/brand-shared";
import { describe, expect, it } from "vitest";

import {
  APP_THEME_PALETTE_IDS,
  APP_THEME_PALETTE_SWATCHES,
} from "./app-palette-shared";
import {
  buildCaptainViewportThemeColor,
  CAPTAIN_THEME_COLORS,
  resolveCaptainThemeColor,
} from "./theme-color-shared";
import { themeTokens } from "./theme-tokens-test-helpers";

describe("theme-color-shared", () => {
  it("paints the browser chrome in each theme's page colour, never navy", () => {
    expect(resolveCaptainThemeColor("dark", "espresso")).toBe("#10100e");
    expect(resolveCaptainThemeColor("light", "espresso")).toBe("#f8f4eb");
    for (const id of APP_THEME_PALETTE_IDS) {
      for (const mode of ["light", "dark"] as const) {
        const color = resolveCaptainThemeColor(mode, id);
        expect(color, `${id} ${mode}`).toBe(
          themeTokens(id, mode)("--background"),
        );
        expect(color).not.toBe(WESTARA_BRAND.navy.toLowerCase());
      }
    }
  });

  it("shows the rendered page, card, ink and gold in the picker", () => {
    for (const id of APP_THEME_PALETTE_IDS) {
      for (const mode of ["light", "dark"] as const) {
        const token = themeTokens(id, mode);
        expect(
          APP_THEME_PALETTE_SWATCHES[id][mode].map((hex) => hex.toLowerCase()),
          `${id} ${mode}`,
        ).toEqual([
          token("--background"),
          token("--captain-product-card-bg"),
          token("--foreground"),
          token("--captain-gold"),
        ]);
      }
    }
  });

  it("emits one unconditional colour when the preference is explicit", () => {
    expect(buildCaptainViewportThemeColor("dark", "rose")).toEqual([
      { color: CAPTAIN_THEME_COLORS.rose.dark },
    ]);
    expect(buildCaptainViewportThemeColor("light", "rose")).toEqual([
      { color: CAPTAIN_THEME_COLORS.rose.light },
    ]);
  });

  it("emits paired light/dark media colours when the preference is system", () => {
    expect(buildCaptainViewportThemeColor("system", "deep-ocean")).toEqual([
      { media: "(prefers-color-scheme: light)", color: "#e8eff7" },
      { media: "(prefers-color-scheme: dark)", color: "#0b1522" },
    ]);
  });
});
