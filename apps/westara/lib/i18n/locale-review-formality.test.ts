import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const APP = fileURLToPath(new URL("../..", import.meta.url));
const SNIPPETS = resolve(APP, "lib/i18n/namespace-snippets");
const OVERLAYS = [
  "da",
  "el",
  "es",
  "fr",
  "it",
  "nl",
  "pl",
  "pt",
  "ru",
] as const;

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
}

function at(value: unknown, path: string[]): unknown {
  let current = value;
  for (const key of path) {
    if (!current || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

describe("locale review formality", () => {
  it("uses the corrected German onboarding title", () => {
    const messages = readJson(resolve(APP, "messages/de.json"));
    expect(
      at(messages, ["onboarding", "shell", "context", "profile", "title"]),
    ).toBe("Wie sollen wir dich nennen?");
  });

  it("translates Google and Apple sign-in in the overlay profile snippets", () => {
    for (const locale of ["da", "es", "it", "fr"] as const) {
      const snippet = readJson(resolve(SNIPPETS, `profile-${locale}.json`));
      const description = at(snippet, [
        "profile",
        "connectedAccounts",
        "description",
      ]);
      expect(description).not.toBe("Optional extra sign-in for this mailbox");
      expect(typeof description).toBe("string");
    }
  });

  it("uses usted and Lei in the household-member API errors", () => {
    const es = readJson(resolve(SNIPPETS, "pages-common-es.json"));
    const it = readJson(resolve(SNIPPETS, "pages-common-it.json"));
    expect(at(es, ["common", "error", "api", "alreadyMember"])).toBe(
      "Esta persona ya está en su hogar.",
    );
    expect(at(it, ["common", "error", "api", "alreadyMember"])).toBe(
      "Questa persona è già nella Sua famiglia.",
    );
  });

  it("does not leave the English 90-day Actuals chip in overlay budget snippets", () => {
    for (const locale of OVERLAYS) {
      const snippet = readJson(
        resolve(SNIPPETS, `budget-fleet-logbook-${locale}.json`),
      );
      expect(at(snippet, ["budget", "forecastPage", "need90Days"])).not.toBe(
        "Need 90 days of Actuals",
      );
      expect(at(snippet, ["budget", "spendPage", "cashflowTitle"])).not.toBe(
        "Household cashflow",
      );
    }
  });

  it("keeps a non-breaking space before the French yearly percent", () => {
    const messages = readJson(resolve(APP, "messages/fr.json"));
    expect(
      at(messages, ["auth", "pricing", "plans", "pro", "yearlySavingsLabel"]),
    ).toBe("36\u00a0% d’économie à l’année");
    expect(
      at(messages, [
        "auth",
        "pricing",
        "plans",
        "family",
        "yearlySavingsLabel",
      ]),
    ).toBe("35\u00a0% d’économie à l’année");
  });
});
