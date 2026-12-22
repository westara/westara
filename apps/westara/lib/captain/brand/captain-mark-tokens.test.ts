import { describe, expect, it } from "vitest";

import {
  CAPTAIN_MARK_CSS_PALETTE,
  CAPTAIN_MARK_PALETTES,
  CAPTAIN_MARK_VARIANT_LABELS,
  captainMarkBorderRadius,
  WESTARA_BRAND,
  WESTARA_BRAND_ASSETS,
} from "@/lib/captain/brand/captain-mark-tokens";

describe("WESTARA_BRAND", () => {
  it("locks Deep Navy and Warm Gold brand hex", () => {
    expect(WESTARA_BRAND.navy).toBe("#0A2540");
    expect(WESTARA_BRAND.gold).toBe("#D4AF37");
  });
});

describe("WESTARA_BRAND_ASSETS", () => {
  it("points production icons under /brand", () => {
    // Shell chrome uses 128px source — not the 800px master (LCP weight).
    expect(WESTARA_BRAND_ASSETS.mark).toBe("/brand/westara-mark-128.png");
    expect(WESTARA_BRAND_ASSETS.mark64).toBe("/brand/westara-mark-64.png");
    expect(WESTARA_BRAND_ASSETS.mark256).toBe("/brand/westara-mark-256.png");
    expect(WESTARA_BRAND_ASSETS.markFull).toBe("/brand/westara-mark.png");
    expect(WESTARA_BRAND_ASSETS.icon).toBe("/brand/westara-icon.png");
    expect(WESTARA_BRAND_ASSETS.appleTouch).toBe("/brand/apple-touch-icon.png");
    expect(WESTARA_BRAND_ASSETS.tabFavicon).toBe("/favicon.png");
    expect(WESTARA_BRAND_ASSETS.faviconDark16).toBe(
      "/brand/favicon-16-dark.png",
    );
    expect(WESTARA_BRAND_ASSETS.faviconLight32).toBe(
      "/brand/favicon-32-light.png",
    );
  });
});

describe("CAPTAIN_MARK_PALETTES", () => {
  it("uses brand gold and navy on dark tiles", () => {
    expect(CAPTAIN_MARK_PALETTES.dark.gold).toBe(WESTARA_BRAND.gold);
    expect(CAPTAIN_MARK_PALETTES.dark.face).toBe(WESTARA_BRAND.navy);
  });

  it("uses a deeper gold stop on light tiles for contrast", () => {
    expect(CAPTAIN_MARK_PALETTES.light.gold).toContain("43");
    expect(CAPTAIN_MARK_PALETTES.light.face).toBe(WESTARA_BRAND.navy);
  });
});

describe("CAPTAIN_MARK_CSS_PALETTE", () => {
  it("uses only load-bearing theme CSS vars for hydration-safe SVG fills", () => {
    expect(Object.keys(CAPTAIN_MARK_CSS_PALETTE).sort()).toEqual([
      "face",
      "gold",
      "pupil",
    ]);
    expect(CAPTAIN_MARK_CSS_PALETTE.gold).toBe("var(--captain-gold)");
    expect(CAPTAIN_MARK_CSS_PALETTE.face).toBe("var(--captain-mark-face)");
    expect(CAPTAIN_MARK_CSS_PALETTE.pupil).toBe("var(--captain-mark-pupil)");
  });
});

describe("CAPTAIN_MARK_VARIANT_LABELS", () => {
  it("labels the shipped crane (lab no longer surfaces owl variants)", () => {
    expect(CAPTAIN_MARK_VARIANT_LABELS.production.title).toContain("Crane");
    // legacy / wave-laurel may still exist in the type for dead SVG paths;
    // Brand Lab only shows production.
    expect(
      CAPTAIN_MARK_VARIANT_LABELS.production.subtitle.toLowerCase(),
    ).toContain("favicon");
  });
});

describe("captainMarkBorderRadius", () => {
  it("uses safer padding for maskable tiles", () => {
    expect(captainMarkBorderRadius(512, true)).toBe("28%");
    expect(captainMarkBorderRadius(32, false)).toBe("18%");
  });
});
