import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

const EXACT = {
  de: "Bitte keine Kontonummern oder Passwörter eingeben.",
  en: "Please don't enter account numbers or passwords.",
} as const;

function readHint(locale: string, kind: "messages" | "snippet"): string {
  const file =
    kind === "messages"
      ? path.join(process.cwd(), "messages", `${locale}.json`)
      : path.join(
          process.cwd(),
          "lib/i18n/namespace-snippets",
          `feedback-${locale}.json`,
        );
  const json = JSON.parse(readFileSync(file, "utf8")) as {
    feedback?: { noSecretsHint?: string };
  };
  return json.feedback?.noSecretsHint ?? "";
}

describe("feedback no-secrets hint", () => {
  it("matches in messages and snippets for every locale", () => {
    const seen = new Set<string>();
    for (const locale of CAPTAIN_LOCALES) {
      const message = readHint(locale, "messages");
      const snippet = readHint(locale, "snippet");
      expect(message.length).toBeGreaterThan(10);
      expect(snippet).toBe(message);
      if (locale === "de" || locale === "en") {
        expect(message).toBe(EXACT[locale]);
      }
      seen.add(message);
    }
    expect(seen.size).toBe(CAPTAIN_LOCALES.length);
  });
});
