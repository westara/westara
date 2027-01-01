import { readFileSync } from "node:fs";
import path from "node:path";

import { WESTARA_BRAND } from "@captain/brand-shared";
import { describe, expect, it } from "vitest";

import { CAPTAIN_THEME_COLORS } from "@/lib/captain/theme/theme-color-shared";

import {
  CAPTAIN_PWA_CHROME_COLOR,
  CAPTAIN_PWA_DESCRIPTION,
  CAPTAIN_PWA_SCREENSHOTS,
  CAPTAIN_PWA_SHORTCUTS,
  CAPTAIN_PWA_STARTUP_IMAGES,
  resolvePwaWaitingWorkerAction,
  withPwaSourcePath,
} from "./pwa-manifest-shared";

function pngSize(publicSrc: string): { width: number; height: number } {
  const file = path.resolve(process.cwd(), "public", publicSrc.slice(1));
  const buf = readFileSync(file);
  expect(buf.subarray(12, 16).toString("ascii")).toBe("IHDR");
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

describe("withPwaSourcePath", () => {
  it("tags captain routes so installed launches stay on-product", () => {
    expect(withPwaSourcePath("/bridge")).toBe("/bridge?source=pwa");
    expect(withPwaSourcePath("/budget/spend")).toBe("/budget/spend?source=pwa");
  });
});

describe("install catalog", () => {
  it("matches the dark app room (#10100e), not marketing navy or gold", () => {
    expect(CAPTAIN_PWA_CHROME_COLOR).toBe(CAPTAIN_THEME_COLORS.espresso.dark);
    expect(CAPTAIN_PWA_CHROME_COLOR).toBe("#10100e");
    expect(CAPTAIN_PWA_CHROME_COLOR).not.toBe(WESTARA_BRAND.navy);
    expect(CAPTAIN_PWA_CHROME_COLOR).not.toBe(WESTARA_BRAND.gold);
  });

  it("ships four habit-loop shortcuts", () => {
    expect(CAPTAIN_PWA_SHORTCUTS.map((item) => item.url)).toEqual([
      "/bridge?source=pwa",
      "/budget?source=pwa",
      "/budget/spend?source=pwa",
      "/fleet?source=pwa",
    ]);
  });

  it("ships a short install description", () => {
    expect(CAPTAIN_PWA_DESCRIPTION).toBe(
      "Holdings, budget, and a private overview of household wealth.",
    );
    expect(CAPTAIN_PWA_DESCRIPTION.length).toBeLessThanOrEqual(324);
  });

  it("ships matched wide and narrow screenshots plus iOS splash media", () => {
    const wide = CAPTAIN_PWA_SCREENSHOTS.filter(
      (shot) => shot.form_factor === "wide",
    );
    const narrow = CAPTAIN_PWA_SCREENSHOTS.filter(
      (shot) => shot.form_factor === "narrow",
    );
    expect(wide.map((shot) => shot.label)).toEqual([
      "Overview of household wealth",
      "Holdings",
      "Budget",
    ]);
    expect(narrow.map((shot) => shot.label)).toEqual(
      wide.map((shot) => shot.label),
    );
    expect(new Set(wide.map((shot) => shot.sizes)).size).toBe(1);
    expect(new Set(narrow.map((shot) => shot.sizes)).size).toBe(1);

    for (const shot of CAPTAIN_PWA_SCREENSHOTS) {
      const { width, height } = pngSize(shot.src);
      expect(`${width}x${height}`).toBe(shot.sizes);
      expect(
        Math.max(width, height) / Math.min(width, height),
      ).toBeLessThanOrEqual(2.3);
      expect(width).toBeGreaterThanOrEqual(320);
      expect(height).toBeGreaterThanOrEqual(320);
      expect(width).toBeLessThanOrEqual(3840);
      expect(height).toBeLessThanOrEqual(3840);
    }

    expect(CAPTAIN_PWA_STARTUP_IMAGES).toHaveLength(8);
    const light = CAPTAIN_PWA_STARTUP_IMAGES.filter((entry) =>
      entry.media.includes("prefers-color-scheme: light"),
    );
    const dark = CAPTAIN_PWA_STARTUP_IMAGES.filter((entry) =>
      entry.media.includes("prefers-color-scheme: dark"),
    );
    expect(light).toHaveLength(4);
    expect(dark).toHaveLength(4);
    for (const entry of CAPTAIN_PWA_STARTUP_IMAGES) {
      expect(entry.media).toMatch(/device-width: \d+px/);
      const size = entry.url.match(/(\d+)x(\d+)\.png$/);
      expect(size).not.toBeNull();
      const { width, height } = pngSize(entry.url);
      expect(width).toBe(Number(size?.[1]));
      expect(height).toBe(Number(size?.[2]));
    }
  });
});

describe("resolvePwaWaitingWorkerAction", () => {
  it("never auto-applies under Playwright", () => {
    expect(
      resolvePwaWaitingWorkerAction({
        webdriver: true,
        visibilityState: "hidden",
      }),
    ).toBe("ignore");
  });

  it("stays quiet when the tab is hidden — never auto-skipWaiting", () => {
    expect(
      resolvePwaWaitingWorkerAction({
        webdriver: false,
        visibilityState: "hidden",
      }),
    ).toBe("ignore");
  });

  it("prompts when the captain is looking", () => {
    expect(
      resolvePwaWaitingWorkerAction({
        webdriver: false,
        visibilityState: "visible",
      }),
    ).toBe("prompt");
  });
});
