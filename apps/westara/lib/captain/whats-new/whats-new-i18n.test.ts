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

const KEYS = [
  "title",
  "description",
  "close",
  "done",
  "helpful",
  "notHelpful",
  "commentLabel",
  "commentPlaceholder",
  "commentRemaining",
  "sendComment",
  "retry",
  "voteError",
  "voteSaved",
] as const;

function chrome(locale: string): Record<string, string> {
  const json = JSON.parse(
    readFileSync(resolve(SNIPPETS, `whats-new-${locale}.json`), "utf8"),
  ) as { whatsNew?: Record<string, string> };
  if (!json.whatsNew) throw new Error(`${locale} missing whatsNew`);
  return json.whatsNew;
}

describe("what's new chrome", () => {
  it("has every chrome key in all 11 locales", () => {
    const en = chrome("en");
    expect(en.title).toBe("What's new");
    expect(en.helpful).toBe("Helpful");
    expect(en.notHelpful).toBe("Not helpful");
    expect(en.sendComment).toBe("Send comment");
    expect(en.voteSaved).toBe("Thanks, saved");
    expect(chrome("de").title).toBe("Neu");
    expect(chrome("de").helpful).toBe("Hilfreich");
    expect(chrome("de").sendComment).toBe("Kommentar senden");
    expect(chrome("de").voteSaved).toBe("Danke, gespeichert");
    for (const locale of LOCALES) {
      const copy = chrome(locale);
      for (const key of KEYS) {
        expect(typeof copy[key], `${locale} ${key}`).toBe("string");
        expect(copy[key]?.trim().length, `${locale} ${key}`).toBeGreaterThan(0);
      }
      expect(Object.keys(copy).sort()).toEqual([...KEYS].sort());
    }
  });

  it("does not paste the English sentences into the other locales", () => {
    const en = chrome("en");
    for (const locale of LOCALES) {
      if (locale === "en") continue;
      const copy = chrome(locale);
      expect(copy.title, locale).not.toBe(en.title);
      expect(copy.description, locale).not.toBe(en.description);
      expect(copy.helpful, locale).not.toBe(en.helpful);
      expect(copy.notHelpful, locale).not.toBe(en.notHelpful);
      expect(copy.voteError, locale).not.toBe(en.voteError);
      expect(copy.voteSaved, locale).not.toBe(en.voteSaved);
      expect(copy.sendComment, locale).not.toBe(en.sendComment);
      expect(copy.commentRemaining, locale).not.toBe(en.commentRemaining);
    }
  });
});
