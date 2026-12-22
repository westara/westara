import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SNIPPETS = fileURLToPath(
  new URL("../../i18n/namespace-snippets/", import.meta.url),
);
const LOCALES = [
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
] as const;

const MENU_KEYS = [
  "helpSupport",
  "helpCenter",
  "sendFeedback",
  "aboutWestara",
] as const;

const ABOUT_KEYS = [
  "copyVersion",
  "copied",
  "copyFailed",
  "imprint",
  "privacy",
  "terms",
  "licenses",
  "licenseInter",
  "licenseGeist",
  "licenseMore",
  "browser",
  "device",
  "desktop",
  "phone",
  "language",
  "close",
] as const;

type UserMenu = Record<string, unknown> & {
  about?: Record<string, unknown>;
  changelog?: Record<string, unknown>;
};

const CHANGELOG_KEYS = [
  "title",
  "description",
  "allUpdates",
  "close",
  "empty",
] as const;

function userMenu(locale: string): UserMenu {
  const json = JSON.parse(
    readFileSync(resolve(SNIPPETS, `pages-common-${locale}.json`), "utf8"),
  ) as { nav?: { userMenu?: UserMenu } };
  const menu = json.nav?.userMenu;
  if (!menu) throw new Error(`${locale} missing nav.userMenu`);
  return menu;
}

function stringsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (!value || typeof value !== "object") return [];
  return Object.values(value).flatMap(stringsIn);
}

describe("Über Westara copy", () => {
  it("keeps the German and English source strings", () => {
    const de = userMenu("de");
    const en = userMenu("en");
    expect(de.helpSupport).toBe("Hilfe & Support");
    expect(de.helpCenter).toBe("Hilfecenter");
    expect(de.sendFeedback).toBe("Feedback senden");
    expect(de.aboutWestara).toBe("Über Westara");
    expect(de.about?.copyVersion).toBe("Versionsinfo kopieren");
    expect(de.about?.copied).toBe("Kopiert");
    expect(de.about?.imprint).toBe("Impressum");
    expect(de.about?.privacy).toBe("Datenschutz");
    expect(de.about?.terms).toBe("AGB");
    expect(de.about?.licenses).toBe("Open-Source-Lizenzen");
    expect(de.about?.licenseMore).toBe(
      "Weitere Pakete listet die App aus dem Build.",
    );
    expect(de.about?.device).toBe("Gerät");
    expect(de.about?.phone).toBe("Telefon");
    expect(de.about?.language).toBe("Sprache");

    expect(en.helpSupport).toBe("Help & Support");
    expect(en.helpCenter).toBe("Help Center");
    expect(en.sendFeedback).toBe("Send Feedback");
    expect(en.aboutWestara).toBe("About Westara");
    expect(en.about?.copyVersion).toBe("Copy version info");
    expect(en.about?.copied).toBe("Copied");
    expect(en.about?.licenses).toBe("Open-source licenses");
    expect(en.about?.licenseMore).toBe(
      "The app lists other packages from the build.",
    );
    expect(en.about?.device).toBe("Device");
    expect(en.about?.phone).toBe("Phone");
    expect(en.about?.language).toBe("Language");
  });

  it("has the help, about, and what's new keys in every locale", () => {
    for (const locale of LOCALES) {
      const menu = userMenu(locale);
      for (const key of MENU_KEYS) {
        expect(typeof menu[key], `${locale} ${key}`).toBe("string");
        expect(String(menu[key]).length).toBeGreaterThan(0);
      }
      for (const key of ABOUT_KEYS) {
        expect(typeof menu.about?.[key], `${locale} about.${key}`).toBe(
          "string",
        );
      }
      expect(typeof menu.whatsNew, locale).toBe("string");
      expect(typeof menu.whatsNewUnread, locale).toBe("string");
      for (const key of CHANGELOG_KEYS) {
        expect(typeof menu.changelog?.[key], `${locale} changelog.${key}`).toBe(
          "string",
        );
        expect(String(menu.changelog?.[key]).length).toBeGreaterThan(0);
      }
    }
    const de = userMenu("de");
    const en = userMenu("en");
    expect(de.whatsNew).toBe("Neu");
    expect(en.whatsNew).toBe("What's new");
    expect(de.whatsNewUnread).toBe("Neue Updates");
    expect(en.whatsNewUnread).toBe("New updates");
    expect(de.changelog?.title).toBe("Neu bei Westara");
    expect(en.changelog?.title).toBe("What's new at Westara");
    expect(de.changelog?.allUpdates).toBe("Alle Updates ansehen");
    expect(en.changelog?.allUpdates).toBe("See all updates");
    expect(de.changelog?.empty).toBe("Bald mehr.");
    expect(en.changelog?.empty).toBe("More soon.");
  });

  it("does not paste the English sentences into the other locales", () => {
    const en = userMenu("en");
    for (const locale of LOCALES) {
      if (locale === "en") continue;
      const menu = userMenu(locale);
      expect(menu.helpSupport, locale).not.toBe(en.helpSupport);
      expect(menu.aboutWestara, locale).not.toBe(en.aboutWestara);
      expect(menu.about?.copyVersion, locale).not.toBe(en.about?.copyVersion);
      expect(menu.about?.licenseMore, locale).not.toBe(en.about?.licenseMore);
      expect(menu.whatsNew, locale).not.toBe(en.whatsNew);
      expect(menu.whatsNewUnread, locale).not.toBe(en.whatsNewUnread);
      expect(menu.changelog?.title, locale).not.toBe(en.changelog?.title);
      expect(menu.changelog?.description, locale).not.toBe(
        en.changelog?.description,
      );
      expect(menu.changelog?.allUpdates, locale).not.toBe(
        en.changelog?.allUpdates,
      );
      expect(menu.changelog?.empty, locale).not.toBe(en.changelog?.empty);
    }
  });

  it("keeps Spanish in the usted form", () => {
    const es = userMenu("es");
    const joined = stringsIn(es).join("\n");
    expect(joined).not.toMatch(/\b(tú|tu|tus)\b/i);
    expect(es.about?.copyFailed).toBe("No se ha podido copiar");
  });
});
