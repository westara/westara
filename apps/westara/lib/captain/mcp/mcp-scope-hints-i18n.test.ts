import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

/** Consent hints for the five scopes added in #271. */
const NEW_HINTS = ["7", "8", "9", "10", "11"] as const;

const appRoot = path.resolve(__dirname, "../../..");

type McpMessages = {
  mcp: { scopeHints: Record<string, string> };
};

function load(locale: string, source: "messages" | "snippets"): McpMessages {
  const file =
    source === "messages"
      ? path.join(appRoot, "messages", `${locale}.json`)
      : path.join(appRoot, "lib/i18n/namespace-snippets", `mcp-${locale}.json`);
  return JSON.parse(readFileSync(file, "utf8")) as McpMessages;
}

describe("MCP consent scope hints for the five new scopes", () => {
  const english = load("en", "snippets").mcp.scopeHints;

  it.each(CAPTAIN_LOCALES)(
    "%s has a non-empty hint for scopes 7–11 in the snippet and in messages",
    (locale) => {
      const snippet = load(locale, "snippets").mcp.scopeHints;
      const messages = load(locale, "messages").mcp.scopeHints;
      for (const key of NEW_HINTS) {
        const text = snippet[key];
        expect(text?.trim().length).toBeGreaterThan(20);
        expect(messages[key]).toBe(text);
        expect(text).not.toMatch(/XBT/i);
        if (locale !== "en") {
          expect(text).not.toBe(english[key]);
        }
      }
    },
  );
});

/** Card A2: shipping short hints 4–6 must be translated. */
const A2_HINTS = ["4", "5", "6"] as const;

describe("MCP consent scope hints 4–6 (Card A2)", () => {
  const english = load("en", "snippets").mcp.scopeHints;

  it.each(CAPTAIN_LOCALES)(
    "%s has translated non-empty hints 4–6 in snippet and messages",
    (locale) => {
      const snippet = load(locale, "snippets").mcp.scopeHints;
      const messages = load(locale, "messages").mcp.scopeHints;
      for (const key of A2_HINTS) {
        const text = snippet[key];
        expect(text?.trim().length).toBeGreaterThan(10);
        expect(messages[key]).toBe(text);
        expect(text).not.toMatch(/XBT\*/i);
        if (locale !== "en" && locale !== "de") {
          expect(text).not.toBe(english[key]);
        }
      }
    },
  );

  it("EL art9Hint uses κρυφές and RU hint 8 uses the FINAL partner-private line", () => {
    const el = load("el", "snippets").mcp as unknown as {
      art9Hint: string;
      scopeIlliquid: string;
    };
    const ru = load("ru", "snippets").mcp as unknown as {
      scopeHints: Record<string, string>;
      scopeIlliquid: string;
    };
    expect(el.art9Hint).toContain("κρυφές");
    expect(el.art9Hint).not.toContain("συγκεκριμένες");
    expect(el.scopeIlliquid).toBe("Σπίτι και αντικείμενα");
    expect(ru.scopeHints["8"]).toBe(
      "Активы минус кредиты. Личные счета других участников не входят.",
    );
    expect(ru.scopeIlliquid).toBe("Жильё и ценности");
  });
});
