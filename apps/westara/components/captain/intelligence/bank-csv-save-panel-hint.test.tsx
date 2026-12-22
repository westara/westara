import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BankCsvSaveOptionsPanel } from "@/components/captain/intelligence/bank-csv-save-panel";
import type { BankCsvImportView } from "@/hooks/use-bank-csv-import";

const HINT_ADD =
  "Upload the same file again and Westara skips transactions that are already imported.";
const HINT_REPLACE =
  "This file replaces earlier file-import lines in these months and rewrites their bank text. Categories you already set stay. Manual Actuals and Open Banking stay.";

function render(mode: "add" | "replace"): string {
  const imp = {
    copy: {
      merge: {
        hint: (m: string) => (m === "replace" ? HINT_REPLACE : HINT_ADD),
      },
      saveSection: {},
    },
    effectiveMergeMode: mode,
    mergeMode: mode,
    fleetCashEligibility: { eligible: false },
    saveOptionsOpen: false,
    includeExpenses: true,
    includeIncome: true,
    excludeAccountTransfers: false,
    transferRowCount: 0,
    savePlan: {
      skippedExpenseCount: 0,
      skippedIncomeCount: 0,
      excludedTransferCount: 0,
    },
  } as unknown as BankCsvImportView;
  return renderToStaticMarkup(createElement(BankCsvSaveOptionsPanel, { imp }));
}

describe("BankCsvSaveOptionsPanel merge hint", () => {
  it("shows the add-mode hint and not the replace hint", () => {
    const html = render("add");
    expect(html).toContain(HINT_ADD);
    expect(html).not.toContain(HINT_REPLACE);
  });

  it("shows the replace-mode hint and not the add hint", () => {
    const html = render("replace");
    expect(html).toContain(HINT_REPLACE);
    expect(html).not.toContain(HINT_ADD);
  });
});
