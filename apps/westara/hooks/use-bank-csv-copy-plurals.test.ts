/**
 * #360 S3-9: `saveSection.softSkipCount` and `saveSection.crossAccountWarning`
 * are ICU plurals in all 11 locales and the copy hook formats them with ICU.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

import da from "@/messages/da.json";
import de from "@/messages/de.json";
import el from "@/messages/el.json";
import en from "@/messages/en.json";
import es from "@/messages/es.json";
import fr from "@/messages/fr.json";
import it_ from "@/messages/it.json";
import nl from "@/messages/nl.json";
import pl from "@/messages/pl.json";
import pt from "@/messages/pt.json";
import ru from "@/messages/ru.json";

const CATALOGS = { da, de, el, en, es, fr, it: it_, nl, pl, pt, ru };

type T = (key: string, values: Record<string, string | number>) => string;

function tFor(locale: keyof typeof CATALOGS): T {
  return createTranslator({
    locale,
    messages: CATALOGS[locale],
    namespace: "bankCsv",
  }) as unknown as T;
}

const account = "SYNTH Giro";

describe("count = 1 and 2 read correctly (DE, EN)", () => {
  it("DE softSkipCount", () => {
    const t = tFor("de");
    expect(t("saveSection.softSkipCount", { count: 1 })).toBe(
      "1 davon übersprungen: Buchung mit gleichem Tag und Betrag schon vorhanden",
    );
    expect(t("saveSection.softSkipCount", { count: 2 })).toBe(
      "2 davon übersprungen: Buchungen mit gleichem Tag und Betrag schon vorhanden",
    );
  });

  it("DE crossAccountWarning", () => {
    const t = tFor("de");
    expect(t("saveSection.crossAccountWarning", { count: 1, account })).toBe(
      "1 Zeile gibt es möglicherweise schon auf SYNTH Giro (gleiches Datum, Betrag, Verwendungszweck)",
    );
    expect(t("saveSection.crossAccountWarning", { count: 2, account })).toBe(
      "2 Zeilen gibt es möglicherweise schon auf SYNTH Giro (gleiches Datum, Betrag, Verwendungszweck)",
    );
  });

  it("EN softSkipCount", () => {
    const t = tFor("en");
    expect(t("saveSection.softSkipCount", { count: 1 })).toBe(
      "1 of them skipped: a booking with the same day and amount already exists",
    );
    expect(t("saveSection.softSkipCount", { count: 2 })).toBe(
      "2 of them skipped: bookings with the same day and amount already exist",
    );
  });

  it("EN crossAccountWarning", () => {
    const t = tFor("en");
    expect(t("saveSection.crossAccountWarning", { count: 1, account })).toBe(
      "1 line may already exist on SYNTH Giro (same date, amount, and description)",
    );
    expect(t("saveSection.crossAccountWarning", { count: 2, account })).toBe(
      "2 lines may already exist on SYNTH Giro (same date, amount, and description)",
    );
  });
});

describe("all 11 locales: valid ICU plural, count and account filled", () => {
  for (const locale of Object.keys(CATALOGS) as (keyof typeof CATALOGS)[]) {
    it(locale, () => {
      const t = tFor(locale);
      for (const count of [1, 2, 5, 22]) {
        const skip = t("saveSection.softSkipCount", { count });
        const cross = t("saveSection.crossAccountWarning", { count, account });
        for (const text of [skip, cross]) {
          expect(text).toContain(String(count));
          expect(text).not.toMatch(/[{}#]/);
        }
        expect(cross).toContain(account);
      }
      const raw = (CATALOGS[locale] as { bankCsv: { saveSection: object } })
        .bankCsv.saveSection as Record<string, string>;
      expect(raw.softSkipCount).toMatch(/^\{count, plural, /);
      expect(raw.crossAccountWarning).toMatch(/^\{count, plural, /);
      if (locale === "pl" || locale === "ru") {
        for (const key of ["softSkipCount", "crossAccountWarning"]) {
          expect(raw[key]).toContain(" few {");
          expect(raw[key]).toContain(" many {");
        }
      }
    });
  }
});

describe("copy hook formats both keys with ICU", () => {
  it("uses t(..., { count }) and not the plain replacer", () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const source = readFileSync(
      path.join(here, "use-bank-csv-copy.ts"),
      "utf8",
    );
    expect(source).toContain('t("saveSection.softSkipCount", { count })');
    expect(source).toContain(
      't("saveSection.crossAccountWarning", { count, account })',
    );
    expect(source).not.toContain('t.raw("saveSection.softSkipCount")');
    expect(source).not.toContain('t.raw("saveSection.crossAccountWarning")');
  });
});
