import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const LOCALES = [
  "en",
  "de",
  "es",
  "fr",
  "it",
  "pt",
  "nl",
  "da",
  "pl",
  "el",
  "ru",
] as const;

const PAGES = [
  "budgetRules",
  "budgetIntelligence",
  "radar",
  "import",
  "settingsProfile",
  "settingsSecurity",
  "settingsBilling",
  "settingsBillingBitcoin",
  "settingsHousehold",
  "settingsIntegrations",
  "settingsSupport",
  "settingsEntitlements",
  "help",
  "reportsAum",
  "reportsRealized",
  "reportsClosed",
] as const;

const DE_LINES: Record<(typeof PAGES)[number], string> = {
  budgetRules: "Einmal merken, dann von allein",
  budgetIntelligence: "Was Grok zu deinem Monat sagt",
  radar: "Was sich auf deiner Liste bewegt",
  import: "Eine Datei wird zu Buchungen",
  settingsProfile: "Name, Sprache und Währung",
  settingsSecurity: "E-Mail, Passwort und Geräte",
  settingsBilling: "Dein Tarif und die Zahlung",
  settingsBillingBitcoin: "Rechnung mit Bitcoin begleichen",
  settingsHousehold: "Wen du an deinem Buch beteiligst",
  settingsIntegrations: "Banken, Kurse und Verbindungen",
  settingsSupport: "Freiwillig zum Betrieb beitragen",
  settingsEntitlements: "Was dein Haushalt nutzen kann",
  help: "Antworten, wenn du etwas suchst",
  reportsAum: "Bestätigte Summen zum Jahresende",
  reportsRealized: "Jeder Verkauf und Teilverkauf",
  reportsClosed: "Wenn eine Position ganz raus ist",
};

function readJson(relativePath: string): Record<string, unknown> {
  return JSON.parse(
    readFileSync(path.join(process.cwd(), relativePath), "utf8"),
  ) as Record<string, unknown>;
}

function wordCount(line: string): number {
  return line.trim().split(/\s+/).filter(Boolean).length;
}

describe("page header sublines", () => {
  it("keeps every new subline short and without a dash", () => {
    for (const locale of LOCALES) {
      const messages = readJson(`messages/${locale}.json`) as {
        pages: Record<
          string,
          { description?: string; shellDescription?: string }
        >;
      };
      for (const page of PAGES) {
        const line = messages.pages[page]?.shellDescription ?? "";
        expect(line, `${locale} ${page}`).not.toBe("");
        expect(messages.pages[page]?.description, `${locale} ${page}`).toBe(
          line,
        );
        expect(line, `${locale} ${page}`).not.toMatch(/—| – | - /);
        expect(
          wordCount(line),
          `${locale} ${page} ${line}`,
        ).toBeLessThanOrEqual(6);
      }
    }
  });

  it("uses the agreed German lines", () => {
    const messages = readJson("messages/de.json") as {
      pages: Record<string, { shellDescription?: string }>;
    };
    for (const [page, line] of Object.entries(DE_LINES)) {
      expect(messages.pages[page]?.shellDescription).toBe(line);
    }
  });

  it("lets settings and help headers use the shared band spacing", () => {
    const css = readFileSync(
      path.join(process.cwd(), "app/globals.css"),
      "utf8",
    );
    expect(css).toContain(
      ".captain-page.profile-page-shell .captain-page-header--band",
    );
    expect(css).toContain(
      ".captain-page.household-page-shell:has(.captain-page-header--band)",
    );
  });
});
