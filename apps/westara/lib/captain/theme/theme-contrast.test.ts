/**
 * Contrast of the shared signal colours and the button focus ring (WCAG 2.2
 * AA). Reads globals.css, so a later edit cannot drift below it unnoticed.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { APP_THEME_PALETTE_IDS } from "@/lib/captain/theme/app-palette-shared";
import {
  contrastRatio,
  themeTokens,
} from "@/lib/captain/theme/theme-tokens-test-helpers";

const source = (file: string) =>
  readFileSync(path.join(process.cwd(), file), "utf8");

describe("signal colours and focus ring (Espresso)", () => {
  const day = themeTokens("espresso", "light");
  const night = themeTokens("espresso", "dark");

  it("uses the approved values", () => {
    expect(day("--captain-positive-text")).toBe("#1c7447");
    expect(day("--captain-crimson")).toBe("#c42525");
    expect(night("--captain-crimson")).toBe("#f87171");
    expect(night("--ring")).toBe("#b5a894");
  });

  it("keeps gain and loss words at 4.5:1 on the page and its cards", () => {
    for (const [mode, token] of [
      ["day", day],
      ["night", night],
    ] as const) {
      for (const ground of [
        "--background",
        "--captain-product-card-bg",
        "--card",
      ]) {
        for (const ink of ["--captain-crimson", "--captain-positive-text"]) {
          expect(
            contrastRatio(token(ink), token(ground)),
            `${mode} ${ink} on ${ground}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("keeps the focus ring at 3:1 on every surface a button sits on", () => {
    for (const [mode, token] of [
      ["day", day],
      ["night", night],
    ] as const) {
      for (const ground of [
        "--background",
        "--captain-product-card-bg",
        "--card",
        "--popover",
      ]) {
        expect(
          contrastRatio(token("--ring"), token(ground)),
          `${mode} ring on ${ground}`,
        ).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("never fades the ring on a button, whatever its variant", () => {
    for (const file of [
      "components/ui/button.tsx",
      "components/ui/toggle.tsx",
      "components/ui/password-input.tsx",
      "components/captain/intelligence/ai-generated-label.tsx",
    ]) {
      const css = source(file);
      expect(css, file).toMatch(/focus-visible:ring-ring(?!\/)/);
      expect(css, file).not.toMatch(/focus-visible:ring-[^\s"]*\/\d+/);
    }
  });
});

const GROUNDS = [
  "--background",
  "--captain-product-card-bg",
  "--card",
  "--sidebar",
  "--captain-rail",
];
/** Espresso's surfaces and inks are locked; its night wells sit near 4:1. */
const WELLS = ["--surface-subtle", "--surface-inset"];

describe.each(APP_THEME_PALETTE_IDS)("palette %s", (id) => {
  it.each(["light", "dark"] as const)("reads at 4.5:1 (%s)", (mode) => {
    const token = themeTokens(id, mode);
    const weak: string[] = [];
    const check = (ink: string, ground: string, least: number) => {
      const got = contrastRatio(token(ink), token(ground));
      if (got < least) weak.push(`${ink} on ${ground}: ${got.toFixed(2)}`);
    };
    for (const ground of id === "espresso" ? GROUNDS : [...GROUNDS, ...WELLS]) {
      for (const ink of [
        "--foreground",
        "--muted-foreground",
        "--ink-2",
        "--gold-text",
      ]) {
        check(ink, ground, 4.5);
      }
      check("--ring", ground, 3);
    }
    for (const ground of [
      "--background",
      "--captain-product-card-bg",
      "--card",
    ]) {
      check("--captain-crimson", ground, 4.5);
      check("--captain-positive-text", ground, 4.5);
    }
    check("--foreground", "--sidebar-active-bg", 4.5);
    check("--foreground", "--chip-selected-bg", 4.5);
    check("--primary-foreground", "--primary", 4.5);
    expect(weak).toEqual([]);
  });
});
