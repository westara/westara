/**
 * zhRtb1Q: the bank-import save options show the statement closing (and the
 * cash balance change) with cents. Source guard (rendering the panel needs
 * the whole import view); the formatter itself is pinned in
 * bank-import-auto-stichtag-shared.test.ts (1.234,56 € / €1,234.56 / 2,00 €).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(path.join(here, rel), "utf8");

const panel = read("bank-csv-save-panel.tsx");
const hook = read("../../../hooks/use-bank-csv-import-save.ts");
const helpers = read("../../../hooks/use-bank-csv-import-save-helpers.ts");

describe("bank import closing balance keeps cents (zhRtb1Q)", () => {
  it("the save options format closing and balance change with cents", () => {
    for (const value of [
      "imp.fleetCashEligibility.closing",
      "imp.fleetCashChange.currentBalance",
      "imp.fleetCashChange.nextBalance",
    ]) {
      expect(panel).toMatch(
        new RegExp(
          `formatBankImportStatementAmount\\(\\s*${value.replace(/\./g, "\\.")},`,
        ),
      );
    }
    // Card 353242427: the change line also shows the signed difference.
    expect(panel).toMatch(
      /formatBankImportSignedDifference\(\s*imp\.fleetCashChange\.difference,/,
    );
    // No whole-euro money formatter left in the panel.
    expect(panel).not.toMatch(/\bformatEur\(/);
  });

  it("the save hook and card confirm format the closing with cents", () => {
    expect(hook).not.toMatch(/\bformatEur\(/);
    expect(hook).toMatch(
      /formatBankImportStatementAmount\(\s*fleetCashEligibility\.closing,/,
    );
    expect(helpers).toMatch(
      /formatBankImportStatementAmount\(input\.closing, input\.formatLocale\)/,
    );
  });
});
