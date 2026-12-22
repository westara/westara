import { WESTARA_BRAND } from "@captain/brand-shared";
import { describe, expect, it } from "vitest";

import {
  buildCaptainViewportThemeColor,
  CAPTAIN_THEME_COLOR_DARK,
  CAPTAIN_THEME_COLOR_LIGHT,
  resolveCaptainThemeColor,
} from "./theme-color-shared";

describe("theme-color-shared", () => {
  it("maps resolved themes to the warm app room tokens, never marketing navy", () => {
    expect(resolveCaptainThemeColor("dark")).toBe("#10100e");
    expect(resolveCaptainThemeColor("light")).toBe("#faf9f6");
    expect(CAPTAIN_THEME_COLOR_DARK).not.toBe(WESTARA_BRAND.navy);
    expect(CAPTAIN_THEME_COLOR_LIGHT).not.toBe(WESTARA_BRAND.navy);
  });

  it("emits an unconditional single themeColor when preference is explicit", () => {
    expect(buildCaptainViewportThemeColor("dark")).toEqual([
      { color: CAPTAIN_THEME_COLOR_DARK },
    ]);
    expect(buildCaptainViewportThemeColor("light")).toEqual([
      { color: CAPTAIN_THEME_COLOR_LIGHT },
    ]);
  });

  it("emits paired light/dark media themeColors when preference is system", () => {
    const entries = buildCaptainViewportThemeColor("system");
    expect(entries).toEqual([
      {
        media: "(prefers-color-scheme: light)",
        color: CAPTAIN_THEME_COLOR_LIGHT,
      },
      {
        media: "(prefers-color-scheme: dark)",
        color: CAPTAIN_THEME_COLOR_DARK,
      },
    ]);
    for (const entry of entries) {
      expect(entry.color.toLowerCase()).not.toBe(
        WESTARA_BRAND.navy.toLowerCase(),
      );
    }
  });
});
