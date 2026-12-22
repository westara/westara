import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  INVESTING_PRINCIPLE_IDS,
  INVESTING_PRINCIPLE_NUMERALS,
  INVESTING_PRINCIPLES_BARE_POSTER_FOOTER,
  INVESTING_PRINCIPLES_DE,
  INVESTING_PRINCIPLES_EN,
  INVESTING_PRINCIPLES_PRODUCT_NAME,
  type InvestingPrinciplesCopy,
} from "@/lib/captain/fleet/investing-principles-shared";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

const messagesDir = path.resolve(__dirname, "../../../messages");

function catalogCopy(locale: string): InvestingPrinciplesCopy {
  const messages = JSON.parse(
    readFileSync(path.join(messagesDir, `${locale}.json`), "utf8"),
  ) as {
    fleet: { investingPrinciples: InvestingPrinciplesCopy };
  };
  return messages.fleet.investingPrinciples;
}

const QUIZ_PHRASES = [
  "bist du diversifiziert",
  "are you diversified",
  "Bist du diversifiziert",
  "Are you diversified",
];

describe("investing principles copy lock", () => {
  it("keeps ten roman numerals", () => {
    expect(INVESTING_PRINCIPLE_IDS).toHaveLength(10);
    expect(INVESTING_PRINCIPLE_NUMERALS).toEqual([
      "I",
      "II",
      "III",
      "IV",
      "V",
      "VI",
      "VII",
      "VIII",
      "IX",
      "X",
    ]);
  });

  it("ships the L-163 German credit and C-08 disclaimer verbatim", () => {
    expect(catalogCopy("de")).toEqual(INVESTING_PRINCIPLES_DE);
    expect(catalogCopy("de").credit).toBe(
      "Historische Angabe zur Quelle: Fidelity Magellan Fund unter Peter Lynch, 1977–1990, 29,2 % p. a. — nicht die Wertentwicklung von Westara Software. Vergangene Wertentwicklung ist kein zuverlässiger Indikator für künftige Ergebnisse. Keine Anlageberatung.",
    );
    expect(catalogCopy("de").disclaimer).toBe(
      "Keine Bank. Keine Anlage-, Steuer- oder Rechtsberatung.",
    );
    expect(catalogCopy("de").credit).toContain(
      INVESTING_PRINCIPLES_PRODUCT_NAME,
    );
    expect(catalogCopy("de").credit).not.toBe(
      INVESTING_PRINCIPLES_DE.creditShort,
    );
  });

  it("mirrors English in every non-German locale", () => {
    for (const locale of CAPTAIN_LOCALES) {
      if (locale === "de") continue;
      expect(catalogCopy(locale)).toEqual(INVESTING_PRINCIPLES_EN);
    }
    expect(INVESTING_PRINCIPLES_EN.credit).toContain("29.2% annualised");
    expect(INVESTING_PRINCIPLES_EN.credit).toContain(
      "not Westara Software performance",
    );
  });

  it("does not ship the bare poster footer or a diversification quiz", () => {
    for (const locale of CAPTAIN_LOCALES) {
      const blob = JSON.stringify(catalogCopy(locale));
      expect(blob).not.toContain(INVESTING_PRINCIPLES_BARE_POSTER_FOOTER);
      for (const phrase of QUIZ_PHRASES) {
        expect(blob.toLowerCase()).not.toContain(phrase.toLowerCase());
      }
    }
  });
});
