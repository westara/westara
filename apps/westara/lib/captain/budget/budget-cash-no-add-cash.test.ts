import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const LOCALES = [
  "de",
  "en",
  "fr",
  "es",
  "it",
  "pt",
  "nl",
  "pl",
  "da",
  "el",
  "ru",
];
const root = path.resolve(__dirname, "../../..");

describe("S2-b (flag on only): no Bargeld hinzufügen in the Portemonnaie copy and sheet", () => {
  it.each(LOCALES)("%s messages + snippet have no cash.page.addCash", (loc) => {
    for (const file of [
      `messages/${loc}.json`,
      `lib/i18n/namespace-snippets/cash-wallet-${loc}.json`,
    ]) {
      const json = JSON.parse(readFileSync(path.join(root, file), "utf8"));
      expect(json.cash.page.addCash).toBeUndefined();
    }
  });

  it("the /cash expense sheet cannot create income (cash without a withdrawal)", () => {
    const src = readFileSync(
      path.join(root, "components/captain/cash/cash-expense-sheet.tsx"),
      "utf8",
    );
    expect(src).not.toMatch(/flow:\s*"expense"\s*\|\s*"income"/);
    expect(src).not.toContain("addCash");
  });
});
