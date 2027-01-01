import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  APP_THEME_PALETTE_COOKIE,
  APP_THEME_PALETTE_DEFAULT,
  APP_THEME_PALETTE_IDS,
  APP_THEME_PALETTE_NAMES,
  appThemePaletteAttribute,
  buildAppThemePaletteCookie,
  parseAppThemePalette,
} from "@/lib/captain/theme/app-palette-shared";

describe("app colour palette (Profil → Farbpalette)", () => {
  it("stores today's look, Espresso, as the default", () => {
    expect(APP_THEME_PALETTE_DEFAULT).toBe("espresso");
    expect(APP_THEME_PALETTE_NAMES.espresso).toBe("Espresso");
    expect(parseAppThemePalette(undefined)).toBe("espresso");
    expect(parseAppThemePalette("neon")).toBe("espresso");
    expect(parseAppThemePalette("chocolate")).toBe("chocolate");
    expect(parseAppThemePalette("deep-ocean")).toBe("deep-ocean");
    expect(parseAppThemePalette("kakaobohne")).toBe("chocolate");
    expect(parseAppThemePalette("blau")).toBe("deep-ocean");
    expect(parseAppThemePalette("kakao")).toBe("espresso");
    expect(parseAppThemePalette("salbei")).toBe("salbei");
    expect(APP_THEME_PALETTE_IDS).toHaveLength(6);
  });

  it("leaves <html> untouched for the default and names the rest", () => {
    expect(appThemePaletteAttribute("espresso")).toBeUndefined();
    expect(appThemePaletteAttribute("chocolate")).toBe("chocolate");
    expect(appThemePaletteAttribute("kakaobohne")).toBe("chocolate");
    expect(appThemePaletteAttribute("blau")).toBe("deep-ocean");
  });

  it("remembers the choice for a year on this device", () => {
    expect(buildAppThemePaletteCookie("deep-ocean", true)).toBe(
      `${APP_THEME_PALETTE_COOKIE}=deep-ocean; Path=/; Max-Age=31536000; SameSite=Lax; Secure`,
    );
    expect(buildAppThemePaletteCookie("deep-ocean", false)).not.toContain(
      "Secure",
    );
  });

  it("gives every other palette its day and night colours in the stylesheet", () => {
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    for (const id of APP_THEME_PALETTE_IDS) {
      if (id === APP_THEME_PALETTE_DEFAULT) continue;
      const day = css.indexOf(`html[data-palette="${id}"]:not(.dark) {`);
      const night = css.indexOf(`html.dark[data-palette="${id}"] {`);
      expect(day, id).toBeGreaterThan(-1);
      expect(night, id).toBeGreaterThan(-1);
      // Night re-tints every surface through the one ink hue.
      const nightBlock = css.slice(night, css.indexOf("}", night));
      expect(nightBlock, id).toContain("--ink-h:");
      expect(nightBlock, id).toContain("--ink-s:");
      const dayBlock = css.slice(day, css.indexOf("}", day));
      for (const token of [
        "--background:",
        "--card:",
        "--foreground:",
        "--border:",
      ]) {
        expect(dayBlock, `${id} ${token}`).toContain(token);
      }
    }
  });

  it("switches card outlines on one line per palette, day and night (2026-12-26)", () => {
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    const outlines = (selector: string) => {
      const block = css.match(
        new RegExp(
          `(?:^|\\n)${selector.replace(/[[\]]/g, "\\$&")} \\{\\s*--captain-card-outlines-day: (\\d+)%;\\s*--captain-card-outlines-night: (\\d+)%;`,
        ),
      );
      return block ? [Number(block[1]), Number(block[2])] : null;
    };
    expect(outlines(":root")).toEqual([0, 40]);
    for (const id of APP_THEME_PALETTE_IDS) {
      if (id === APP_THEME_PALETTE_DEFAULT) continue;
      expect(outlines(`html[data-palette="${id}"]`), id).toEqual([100, 100]);
    }
    // Both the line and the hairline shadow obey the switch, day and night.
    const borders = css.match(/--captain-product-card-border:[^;]+;/g) ?? [];
    const shadows = css.match(/--captain-product-card-shadow: 0[^;]+;/g) ?? [];
    expect(borders.length).toBeGreaterThanOrEqual(2);
    expect(shadows).toHaveLength(2);
    for (const rule of [...borders, ...shadows]) {
      expect(rule).toContain("var(--captain-card-outlines)");
    }
  });

  it("keeps the line on notices whatever the palette says", () => {
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    for (const selector of [".captain-hint-card", ".captain-hint-group"]) {
      const start = css.indexOf(`\n${selector} {`);
      expect(start, selector).toBeGreaterThan(-1);
      expect(css.slice(start, css.indexOf("}", start)), selector).toContain(
        "var(--captain-line-border)",
      );
    }
  });

  it("is read on the server, so the page paints in it from the first frame", () => {
    const layout = readFileSync(
      path.join(process.cwd(), "app/layout.tsx"),
      "utf8",
    );
    expect(layout).toContain(
      "data-palette={appThemePaletteAttribute(shell.palette)}",
    );
    const shell = readFileSync(
      path.join(process.cwd(), "lib/captain/theme/shell-html-props.ts"),
      "utf8",
    );
    expect(shell).toContain("cookieStore.get(APP_THEME_PALETTE_COOKIE)");
  });

  it("names every palette in all 11 languages (2026-12-21)", () => {
    const find = (node: unknown): Record<string, string> | null => {
      if (!node || typeof node !== "object") return null;
      for (const [key, value] of Object.entries(node)) {
        if (key === "paletteNames") return value as Record<string, string>;
        const hit = find(value);
        if (hit) return hit;
      }
      return null;
    };
    const locales = [
      "da",
      "de",
      "el",
      "en",
      "es",
      "fr",
      "it",
      "nl",
      "pl",
      "pt",
      "ru",
    ];
    for (const locale of locales) {
      const messages = JSON.parse(
        readFileSync(
          path.join(process.cwd(), "messages", `${locale}.json`),
          "utf8",
        ),
      );
      const names = find(messages);
      for (const id of APP_THEME_PALETTE_IDS) {
        expect(names?.[id]?.trim(), `${locale} ${id}`).toBeTruthy();
      }
    }
    // Chocolate and Deep Ocean are proper nouns, the same in every language.
    for (const locale of locales) {
      const names = find(
        JSON.parse(
          readFileSync(
            path.join(process.cwd(), "messages", `${locale}.json`),
            "utf8",
          ),
        ),
      );
      expect(names?.chocolate, locale).toBe("Chocolate");
      expect(names?.["deep-ocean"], locale).toBe("Deep Ocean");
    }
    // Salbei keeps its name in every language (2026-12-29).
    const en = find(
      JSON.parse(
        readFileSync(path.join(process.cwd(), "messages", "en.json"), "utf8"),
      ),
    );
    expect(en?.salbei).toBe("Salbei");
  });
});
