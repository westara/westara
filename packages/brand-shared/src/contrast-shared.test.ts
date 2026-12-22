import { describe, expect, it } from "vitest";

import { WESTARA_BRAND } from "./assets-shared";
import {
  contrastRatio,
  WCAG_AA_LARGE_TEXT,
  WCAG_AA_NORMAL_TEXT,
} from "./contrast-shared";
import { WESTARA_BRAND_A11Y } from "./lockup-shared";

describe("Westara brand contrast policy", () => {
  it("navy body on cream plate meets AA normal text", () => {
    const ratio = contrastRatio(WESTARA_BRAND.navy, WESTARA_BRAND.creamPlate);
    expect(ratio).toBeGreaterThanOrEqual(WCAG_AA_NORMAL_TEXT);
  });

  it("navy label on champagne CTA meets AA normal text", () => {
    const ratio = contrastRatio(WESTARA_BRAND.navy, WESTARA_BRAND.goldCta);
    expect(ratio).toBeGreaterThanOrEqual(WCAG_AA_NORMAL_TEXT);
  });

  it("gold fails as body text on cream (accent-only policy)", () => {
    const ratio = contrastRatio(WESTARA_BRAND.gold, WESTARA_BRAND.creamPlate);
    expect(WESTARA_BRAND_A11Y.goldAsBodyText).toBe(false);
    // If this starts passing, re-check a11y policy — gold must stay accent.
    expect(ratio).toBeLessThan(WCAG_AA_NORMAL_TEXT);
  });

  it("gold on install navy is usable as large accent (not body)", () => {
    const ratio = contrastRatio(WESTARA_BRAND.gold, WESTARA_BRAND.installBlack);
    expect(ratio).toBeGreaterThanOrEqual(WCAG_AA_LARGE_TEXT);
  });
});
