import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

const appRoot = path.resolve(__dirname, "../../..");

function notVisibleYet(locale: string): string {
  const messages = JSON.parse(
    readFileSync(path.join(appRoot, "messages", `${locale}.json`), "utf8"),
  ) as { aiReadTools: { notVisibleYet: string } };
  return messages.aiReadTools.notVisibleYet;
}

describe("aiReadTools.notVisibleYet", () => {
  it("exists in every locale and is not the old English tool sentence", () => {
    for (const locale of CAPTAIN_LOCALES) {
      const text = notVisibleYet(locale);
      expect(text.length).toBeGreaterThan(10);
      expect(text).not.toBe("I can't see that yet.");
    }
  });

  it("DE copy is German", () => {
    expect(notVisibleYet("de")).toContain("Büchern");
  });
});
