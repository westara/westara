import { describe, expect, it } from "vitest";

import {
  WESTARA_BRAND,
  WESTARA_BRAND_ASSETS,
  WESTARA_PWA_ICON_VERSION,
  westaraBrandAbsoluteUrl,
  westaraPwaIconSrc,
} from "./assets-shared";
import {
  WESTARA_BRAND_EXTERNAL_DO,
  WESTARA_BRAND_EXTERNAL_DONT,
} from "./lockup-shared";
import { SITE_PALETTES, WEBSITE_PALETTE } from "./palettes-shared";
import { getWestaraPublicKitCopy } from "./public-kit-copy-shared";

describe("westaraPwaIconSrc", () => {
  it("appends the single shared version", () => {
    expect(westaraPwaIconSrc("/brand/pwa-512.png")).toBe(
      `/brand/pwa-512.png?v=${WESTARA_PWA_ICON_VERSION}`,
    );
  });

  it("uses & when path already has a query", () => {
    expect(westaraPwaIconSrc("/brand/x.png?foo=1")).toBe(
      `/brand/x.png?foo=1&v=${WESTARA_PWA_ICON_VERSION}`,
    );
  });
});

describe("WESTARA_BRAND_ASSETS", () => {
  it("covers shell, install, favicon, and OG paths", () => {
    expect(WESTARA_BRAND_ASSETS.mark).toContain("westara-mark-128");
    expect(WESTARA_BRAND_ASSETS.mark64).toContain("westara-mark-64");
    expect(WESTARA_BRAND_ASSETS.pwaMaskable512).toContain("maskable");
    expect(WESTARA_BRAND_ASSETS.og).toContain("og-default");
    expect(WESTARA_BRAND.navy).toBe("#0A2540");
    expect(WESTARA_BRAND.gold).toBe("#D4AF37");
    const active = SITE_PALETTES[WEBSITE_PALETTE];
    expect(WESTARA_BRAND.plateDark).toBe(active.light.brand);
    expect(WESTARA_BRAND.plateLight).toBe(active.light.canvas);
    expect(WESTARA_BRAND.onPlateDark).toBe(active.light.onBrand);
    expect(WESTARA_BRAND.inkMuted).toBe(active.light.inkMuted);
    expect(WESTARA_BRAND.installBlack).toBe(active.light.brand);
    expect(WESTARA_BRAND.creamPlate).toBe(active.light.canvas);
    expect(WESTARA_BRAND.themeColorLight).toBe(active.light.canvas);
    expect(WESTARA_BRAND.themeColorDark).toBe(active.dark.canvas);
  });
});

describe("westaraBrandAbsoluteUrl", () => {
  it("joins origin and path with cache bust by default", () => {
    expect(
      westaraBrandAbsoluteUrl(
        "https://app.westara.io/",
        WESTARA_BRAND_ASSETS.mark64,
      ),
    ).toBe(
      `https://app.westara.io${WESTARA_BRAND_ASSETS.mark64}?v=${WESTARA_PWA_ICON_VERSION}`,
    );
  });
});

describe("public kit colours", () => {
  it.each(["en", "de", "es", "fr", "it", "pt", "nl", "da", "pl", "el", "ru"])(
    "lists Chocolate cacao, not Deep Navy, as the primary (%s)",
    (code) => {
      const kit = getWestaraPublicKitCopy(code);
      expect(kit.colors[0]?.hex).toBe("#2B1B10");
      expect(kit.colors.map((c) => c.hex)).not.toContain("#0A2540");
      expect(kit.colors[0]?.name).toMatch(/Chocolate/);
      expect(kit.doItems.join(" ")).not.toMatch(/\bInter\b/);
    },
  );
});

describe("public kit locale parity", () => {
  it("every marketing kit locale keeps do/dont length and native title", () => {
    const en = getWestaraPublicKitCopy("en");
    expect(en.title.toLowerCase()).toMatch(/press/);
    expect(en.logosTitle).toBeTruthy();
    expect(en.usageLead.length).toBeGreaterThan(20);
    expect(en.downloads.every((d) => d.preview)).toBe(true);
    expect(en.doItems).toHaveLength(WESTARA_BRAND_EXTERNAL_DO.length);
    expect(en.dontItems).toHaveLength(WESTARA_BRAND_EXTERNAL_DONT.length);

    const titles: Record<string, RegExp> = {
      de: /presse/i,
      es: /prensa/i,
      fr: /presse/i,
      it: /stampa/i,
      pt: /imprensa/i,
      nl: /pers/i,
      da: /presse/i,
      pl: /prasow/i,
      el: /τύπου/i,
      ru: /пресс/i,
    };
    for (const [code, titleRe] of Object.entries(titles)) {
      const kit = getWestaraPublicKitCopy(code);
      expect(kit.title, code).toMatch(titleRe);
      expect(kit.doItems, code).toHaveLength(en.doItems.length);
      expect(kit.dontItems, code).toHaveLength(en.dontItems.length);
      expect(kit.downloads, code).toHaveLength(en.downloads.length);
      expect(kit.usageLead.toLowerCase(), code).not.toMatch(/endorsement/);
    }

    expect(getWestaraPublicKitCopy("es").downloadLabel.toLowerCase()).toMatch(
      /descarg/,
    );
    expect(getWestaraPublicKitCopy("nl").downloadLabel.toLowerCase()).toMatch(
      /download/,
    );
    expect(getWestaraPublicKitCopy("fr").backHome).toMatch(/Accueil/);
    expect(getWestaraPublicKitCopy("it").backHome).toMatch(/Inizio/);
    expect(getWestaraPublicKitCopy("ru").downloadLabel).toMatch(/Скачать/);
    expect(getWestaraPublicKitCopy("ru").backHome).toMatch(/главн/i);
  });
});
