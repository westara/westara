import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { CAPTAIN_LOCALES } from "@/lib/i18n/config";
import { productMessagesForLocale } from "@/lib/i18n/product-messages-shared";

const HOOK_SOURCE = [
  "../../hooks/use-budget-copy.ts",
  "../../hooks/use-budget-copy-inbox-receipts.ts",
]
  .map((file) => readFileSync(join(__dirname, file), "utf8"))
  .join("\n");

function receiptSheetKeysFromHook(): string[] {
  const keys = new Set<string>();
  const pattern = /t(?:\.raw)?\("receiptSheet\.([^"]+)"\)/g;
  for (const match of HOOK_SOURCE.matchAll(pattern)) {
    const key = match[1];
    if (key) keys.add(key);
  }
  return [...keys].sort();
}

describe("budget.receiptSheet copy", () => {
  const hookKeys = receiptSheetKeysFromHook();

  it("useBudgetCopy reads a non-empty receiptSheet key set", () => {
    expect(hookKeys.length).toBeGreaterThan(10);
    expect(hookKeys).toEqual(
      expect.arrayContaining([
        "close",
        "dropAria",
        "howToSteps",
        "leftover",
        "reviewHint",
      ]),
    );
  });

  it("ships every hook key in all product catalogs", () => {
    for (const locale of CAPTAIN_LOCALES) {
      const sheet = (
        productMessagesForLocale(locale) as {
          budget: { receiptSheet: Record<string, unknown> };
        }
      ).budget.receiptSheet;
      expect(sheet, locale).toBeTypeOf("object");
      for (const key of hookKeys) {
        const value = sheet[key];
        if (key === "howToSteps") {
          expect(Array.isArray(value), `${locale}.${key}`).toBe(true);
          expect(
            (value as unknown[]).length,
            `${locale}.${key}`,
          ).toBeGreaterThan(0);
          continue;
        }
        expect(typeof value, `${locale}.${key}`).toBe("string");
        expect(String(value).length, `${locale}.${key}`).toBeGreaterThan(0);
      }
    }
  });
});
