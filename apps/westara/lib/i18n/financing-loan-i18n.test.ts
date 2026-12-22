import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SNIPPETS = fileURLToPath(
  new URL("./namespace-snippets/", import.meta.url),
);
const KEYS = [
  "financingLoanLead",
  "financingLoanHelp",
  "financingLoanHelpAria",
] as const;
const LOCALES = ["da", "de", "el", "es", "fr", "it", "nl", "pl", "pt", "ru"];

function snippetValue(locale: string, key: string): string {
  const json = JSON.parse(
    readFileSync(
      resolve(SNIPPETS, `budget-fleet-logbook-${locale}.json`),
      "utf8",
    ),
  ) as unknown;
  const found = findString(json, key);
  if (!found) throw new Error(`${locale} missing ${key}`);
  return found;
}

function findString(value: unknown, key: string): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  if (typeof record[key] === "string") return record[key];
  for (const child of Object.values(record)) {
    const found = findString(child, key);
    if (found) return found;
  }
  return undefined;
}

describe("Finanzierung sheet copy", () => {
  it("keeps the English and German source strings", () => {
    expect(snippetValue("en", "financingLoanLead")).toBe(
      "Remaining principal outside an asset",
    );
    expect(snippetValue("en", "financingLoanHelp")).toBe(
      "How this financing counts",
    );
    expect(snippetValue("en", "financingLoanHelpAria")).toBe(
      "Open help for financing",
    );
    expect(snippetValue("de", "financingLoanLead")).toBe(
      "Restschuld ohne Sachwert",
    );
    expect(snippetValue("de", "financingLoanHelp")).toBe(
      "So zählt die Finanzierung",
    );
    expect(snippetValue("de", "financingLoanHelpAria")).toBe(
      "Hilfe zur Finanzierung öffnen",
    );
  });

  it("does not leave the English sentence in another locale", () => {
    for (const locale of LOCALES) {
      for (const key of KEYS) {
        expect(snippetValue(locale, key), `${locale} ${key}`).not.toBe(
          snippetValue("en", key),
        );
      }
    }
  });
});
