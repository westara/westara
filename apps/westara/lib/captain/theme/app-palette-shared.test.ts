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
    expect(parseAppThemePalette("blau")).toBe("blau");
  });

  it("leaves <html> untouched for the default and names the rest", () => {
    expect(appThemePaletteAttribute("espresso")).toBeUndefined();
    expect(appThemePaletteAttribute("kakaobohne")).toBe("kakaobohne");
  });

  it("remembers the choice for a year on this device", () => {
    expect(buildAppThemePaletteCookie("blau", true)).toBe(
      `${APP_THEME_PALETTE_COOKIE}=blau; Path=/; Max-Age=31536000; SameSite=Lax; Secure`,
    );
    expect(buildAppThemePaletteCookie("blau", false)).not.toContain("Secure");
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
    for (const locale of [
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
    ]) {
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
    // German words stay out of other languages: Blau is „Blue“ in English.
    const en = find(
      JSON.parse(
        readFileSync(path.join(process.cwd(), "messages", "en.json"), "utf8"),
      ),
    );
    expect(en?.blau).toBe("Blue");
  });
});
