import { readFileSync } from "node:fs";
import path from "node:path";
import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";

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
const APP = path.resolve(__dirname, "../../..");

function load(locale: string) {
  return JSON.parse(
    readFileSync(path.join(APP, "messages", `${locale}.json`), "utf8"),
  ) as { budget: { bulkDelete: Record<string, string> } };
}

const SAMPLE = {
  count: 3,
  sum: "-42,00 €",
  label: "Test Payee",
  date: "01.02.2026",
  amount: "-10,00 €",
  from: "01.02.2026",
  to: "20.02.2026",
  done: 2,
  total: 5,
  deleted: 2,
  remaining: 3,
};

describe("budget.bulkDelete copy", () => {
  const en = load("en").budget.bulkDelete;

  it.each(LOCALES)("%s has every key and formats without error", (locale) => {
    const messages = load(locale);
    const block = messages.budget.bulkDelete;
    expect(Object.keys(block).sort()).toEqual(Object.keys(en).sort());
    const t = createTranslator({
      locale,
      messages,
      namespace: "budget.bulkDelete",
    });
    for (const key of Object.keys(en)) {
      for (const count of [1, 2, 5, 21, 130]) {
        const text = (t as (k: string, v: object) => string)(key, {
          ...SAMPLE,
          count,
        });
        expect(text.trim().length, `${locale}.${key}`).toBeGreaterThan(0);
        expect(text, `${locale}.${key}`).not.toMatch(/[{}]/);
      }
    }
  });

  it("keeps the same placeholders in every locale", () => {
    const names = (s: string) =>
      [...s.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]);
    for (const locale of LOCALES) {
      const block = load(locale).budget.bulkDelete;
      for (const [key, value] of Object.entries(block)) {
        const want = new Set(names(en[key]));
        const got = new Set(names(value));
        // A locale may drop a placeholder in a one-branch, never add one.
        for (const n of got) expect(want, `${locale}.${key}`).toContain(n);
      }
    }
  });

  it("German addresses the user with du and never says Sie", () => {
    const de = Object.values(load("de").budget.bulkDelete).join("\n");
    expect(de).not.toMatch(/\bSie\b|\bIhr(e|en|er)?\b/);
    expect(de).toMatch(/\bdu\b|\bdeine[nr]?\b|\bhake\b|\bprüfe\b|\bversuch\b/i);
  });

  it("never writes XBT*", () => {
    for (const locale of LOCALES) {
      expect(JSON.stringify(load(locale).budget.bulkDelete)).not.toMatch(
        /XBT\*/,
      );
    }
  });
});
