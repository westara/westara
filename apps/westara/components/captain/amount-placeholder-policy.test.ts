import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const ROOT = path.join(__dirname, "..");

function tsxFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "ops" ? [] : tsxFiles(full);
    return /(?<!\.test)\.tsx$/.test(entry.name) ? [full] : [];
  });
}

/**
 * A grey number in an empty amount field reads as a saved amount. Amount
 * fields start empty; the label and the currency sign say what goes in.
 */
describe("amount fields", () => {
  it("never show a number as placeholder", () => {
    const hits = tsxFiles(ROOT).flatMap((file) =>
      [
        ...readFileSync(file, "utf8").matchAll(
          /<(?:MoneyAmountField|LocaleNumberInput|GermanNumberInput)\b[\s\S]*?\/>/g,
        ),
      ]
        .map(([tag]) => /placeholder=(\{[^}]*\}|"[^"]*")/.exec(tag)?.[1])
        .filter(
          (value) =>
            value != null &&
            !/^"\D*"$/.test(value) &&
            value !== "{placeholder}" &&
            !/amountAnyPlaceholder/.test(value),
        )
        .map((value) => `${path.relative(ROOT, file)}: ${value}`),
    );
    expect(hits).toEqual([]);
  });
});
