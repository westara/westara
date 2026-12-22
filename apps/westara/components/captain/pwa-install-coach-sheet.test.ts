import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  type PwaInstallCoachCopy,
  resolvePwaInstallCoachContent,
} from "@/components/captain/pwa-install-coach-sheet";
import type { PwaInstallCoachVariant } from "@/lib/captain/core/pwa-install-shared";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

type PwaMessagesShape = {
  common: {
    pwa: {
      coachTitle: string;
      coachDescription: string;
      coachDescriptionDesktop: string;
      coachDescriptionFirefoxDesktop: string;
      gotIt: string;
      iosChromeNote: string;
      iosChromeAddressBarNote: string;
      chromeDesktopInstalledNote: string;
      steps: Record<string, string>;
    };
  };
};

function loadCoachCopy(locale: string): PwaInstallCoachCopy {
  const raw = readFileSync(
    path.join(process.cwd(), "messages", `${locale}.json`),
    "utf8",
  );
  const { pwa } = (JSON.parse(raw) as PwaMessagesShape).common;
  return {
    title: pwa.coachTitle,
    description: pwa.coachDescription,
    descriptionDesktop: pwa.coachDescriptionDesktop,
    descriptionFirefoxDesktop: pwa.coachDescriptionFirefoxDesktop,
    gotIt: pwa.gotIt,
    steps: {
      ios: [pwa.steps.ios1 ?? "", pwa.steps.ios2 ?? "", pwa.steps.ios3 ?? ""],
      iosChrome: [
        pwa.steps.iosChrome1 ?? "",
        pwa.steps.iosChrome2 ?? "",
        pwa.steps.iosChrome3 ?? "",
      ],
      macSafari: [
        pwa.steps.mac1 ?? "",
        pwa.steps.mac2 ?? "",
        pwa.steps.mac3 ?? "",
      ],
      chromeDesktop: [
        pwa.steps.chromeDesktop1 ?? "",
        pwa.steps.chromeDesktop2 ?? "",
        pwa.steps.chromeDesktop3 ?? "",
      ],
      chromeAndroid: [
        pwa.steps.chromeAndroid1 ?? "",
        pwa.steps.chromeAndroid2 ?? "",
        pwa.steps.chromeAndroid3 ?? "",
      ],
      edgeDesktop: [
        pwa.steps.edgeDesktop1 ?? "",
        pwa.steps.edgeDesktop2 ?? "",
        pwa.steps.edgeDesktop3 ?? "",
      ],
      firefoxDesktop: [
        pwa.steps.firefoxDesktop1 ?? "",
        pwa.steps.firefoxDesktop2 ?? "",
        pwa.steps.firefoxDesktop3 ?? "",
      ],
      desktop: [
        pwa.steps.desktop1 ?? "",
        pwa.steps.desktop2 ?? "",
        pwa.steps.desktop3 ?? "",
      ],
    },
    iosChromeNote: pwa.iosChromeNote,
    iosChromeAddressBarNote: pwa.iosChromeAddressBarNote,
    chromeDesktopInstalledNote: pwa.chromeDesktopInstalledNote,
  };
}

const ALL_VARIANTS: readonly PwaInstallCoachVariant[] = [
  "ios",
  "ios-chrome",
  "mac-safari",
  "chrome-desktop",
  "chrome-android",
  "edge-desktop",
  "firefox-desktop",
  "desktop-generic",
];

describe("resolvePwaInstallCoachContent", () => {
  it("guides Desktop Chrome users through Cast, save, and share and notes Open in Westara", () => {
    const en = loadCoachCopy("en");
    const chrome = resolvePwaInstallCoachContent("chrome-desktop", en);

    expect(chrome.description).toBe(en.descriptionDesktop);
    expect(chrome.steps[0]).toContain("⋮");
    expect(chrome.steps[1]).toContain("Cast, save, and share");
    expect(chrome.steps[1]).toContain("Install Westara");
    expect(chrome.note).toContain("Open in Westara");

    const de = loadCoachCopy("de");
    const chromeDe = resolvePwaInstallCoachContent("chrome-desktop", de);
    expect(chromeDe.steps[1]).toContain("Streamen, speichern und teilen");
    expect(chromeDe.note).toContain("In Westara öffnen");
  });

  it("guides Android Chrome users through the mobile menu instead of desktop copy", () => {
    const en = loadCoachCopy("en");
    const android = resolvePwaInstallCoachContent("chrome-android", en);

    expect(android.description).toBe(en.description);
    expect(android.steps[0]).toContain("⋮");
    expect(android.steps[1]).toContain("Add to Home screen");
    expect(android.steps.join(" ").toLowerCase()).not.toContain("desktop");
    expect(android.note).toBeNull();
  });

  it("guides iOS Chrome users to Chrome's address bar Share button", () => {
    const en = loadCoachCopy("en");
    const iosChrome = resolvePwaInstallCoachContent("ios-chrome", en);

    expect(iosChrome.description).toBe(en.description);
    expect(iosChrome.steps[0]).toContain("address bar");
    expect(iosChrome.steps[0]).not.toContain("Safari");
    expect(iosChrome.note).toBe(en.iosChromeAddressBarNote);
  });

  it("guides Desktop Edge and Desktop Firefox accurately", () => {
    const en = loadCoachCopy("en");
    const edge = resolvePwaInstallCoachContent("edge-desktop", en);
    expect(edge.description).toBe(en.descriptionDesktop);
    expect(edge.steps[1]).toContain("Apps");
    expect(edge.note).toBe(en.chromeDesktopInstalledNote);

    const firefox = resolvePwaInstallCoachContent("firefox-desktop", en);
    expect(firefox.description).toBe(en.descriptionFirefoxDesktop);
    expect(firefox.steps[0]).toContain("Chrome");
    expect(firefox.note).toBeNull();
  });

  it.each(CAPTAIN_LOCALES)(
    "populates non-empty description and 3 steps for every variant in %s",
    (locale) => {
      const copy = loadCoachCopy(locale);
      for (const variant of ALL_VARIANTS) {
        const content = resolvePwaInstallCoachContent(variant, copy);
        expect(content.description.trim().length).toBeGreaterThan(10);
        expect(content.steps).toHaveLength(3);
        for (const step of content.steps) {
          expect(step.trim().length).toBeGreaterThan(5);
        }
      }
    },
  );
});
