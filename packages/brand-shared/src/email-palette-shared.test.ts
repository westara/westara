import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  contrastRatio,
  opaqueColor,
  WCAG_AA_NORMAL_TEXT,
} from "./contrast-shared";
import {
  WESTARA_EMAIL_PALETTE,
  westaraEmailColors,
} from "./email-palette-shared";
import {
  COLOR_MODES,
  SITE_PALETTES,
  type SitePaletteId,
  WEBSITE_PALETTE,
} from "./palettes-shared";

const PALETTE_IDS = Object.keys(SITE_PALETTES) as SitePaletteId[];

describe("opaqueColor", () => {
  it("mixes rgba with its ground and keeps a hex", () => {
    expect(opaqueColor("#0A2540", "#FFFFFF")).toBe("#0A2540");
    expect(opaqueColor("rgba(0, 0, 0, 0.5)", "#FFFFFF")).toBe("#808080");
    expect(opaqueColor("rgba(255, 0, 0, 1)", "#000000")).toBe("#FF0000");
  });

  it("rejects what it cannot mix", () => {
    expect(() => opaqueColor("linear-gradient(red, blue)", "#FFFFFF")).toThrow(
      /Invalid color/,
    );
    expect(() => opaqueColor("#FFF", "#FFFFFF")).toThrow(/Invalid hex/);
  });
});

describe("email colours", () => {
  it("follow the website palette", () => {
    expect(WESTARA_EMAIL_PALETTE).toBe(WEBSITE_PALETTE);
    const site = SITE_PALETTES[WEBSITE_PALETTE];
    const mail = westaraEmailColors();
    expect(mail.light.cta).toBe(site.light.cta);
    expect(mail.light.headline).toBe(site.light.ink);
    expect(mail.dark.cta).toBe(site.dark.cta);
  });

  // Any palette can become the mail palette, so each one has to work today.
  describe.each(PALETTE_IDS)("%s", (id) => {
    it.each(COLOR_MODES)("%s: opaque hex only, readable text", (mode) => {
      const c = westaraEmailColors(id)[mode];
      for (const value of Object.values(c)) {
        expect(value).toMatch(/^#[0-9A-F]{6}$/);
      }
      for (const [text, ground] of [
        [c.headline, c.page],
        [c.ink, c.page],
        [c.ink, c.panel],
        [c.muted, c.page],
        [c.link, c.page],
        [c.link, c.panel],
        [c.ctaText, c.cta],
      ] as const) {
        expect(contrastRatio(text, ground)).toBeGreaterThanOrEqual(
          WCAG_AA_NORMAL_TEXT,
        );
      }
    });
  });

  it("the shared template holds no colour of its own", () => {
    const source = readFileSync(
      path.join(
        path.dirname(fileURLToPath(import.meta.url)),
        "email-lockup-shared.ts",
      ),
      "utf8",
    );
    expect(source).not.toMatch(/#[0-9A-Fa-f]{6}\b|rgba?\(/);
  });
});
