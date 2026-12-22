import { describe, expect, it } from "vitest";

import type { ImportRowManifestEntry } from "@/lib/captain/core/types";
import {
  isNewImportRowForAccount,
  rowViewForAccount,
  splitImportTradeLine,
  summaryWithoutWorkbookAccount,
  transactionImportCommitFocus,
  transactionImportFocus,
} from "@/lib/captain/import/import-confirm-focus-shared";

function row(
  over: Partial<ImportRowManifestEntry> = {},
): ImportRowManifestEntry {
  return {
    sheet: "transactions",
    row: 1,
    status: "clean",
    flags: [],
    summary: "Buy · 10 · Volksbank Depot",
    willImport: true,
    ...over,
  };
}

const accounts = [
  { id: "mb", name: "VR Port MB", accountType: "bank_portfolio" },
  { id: "nb", name: "VR Port NB", accountType: "bank_portfolio" },
];

describe("transaction import focus", () => {
  it("hides the new count until a depot is selected", () => {
    expect(transactionImportFocus([row()], null).newCount).toBeNull();
  });

  it("counts a row as new only on depots that do not already hold it", () => {
    const entries = [
      row({ row: 1, duplicateOnAccountIds: ["mb"] }),
      row({ row: 2, duplicateOnAccountIds: [] }),
    ];
    expect(transactionImportFocus(entries, "mb")).toMatchObject({
      newCount: 1,
      duplicateCount: 1,
    });
    expect(transactionImportFocus(entries, "nb").newCount).toBe(2);
    const onNb = entries[0];
    expect(onNb && isNewImportRowForAccount(onNb, "nb")).toBe(true);
  });

  it("falls back to the server willImport flag when depots were not stamped", () => {
    expect(isNewImportRowForAccount(row({ willImport: true }), "mb")).toBe(
      true,
    );
    expect(isNewImportRowForAccount(row({ willImport: false }), "mb")).toBe(
      false,
    );
  });

  it("leaves suspicious and in-file duplicates out of the new count", () => {
    const entries = [
      row({ status: "suspicious", willImport: false }),
      row({
        flags: [{ code: "duplicate_workbook", message: "dup" }],
        willImport: false,
      }),
    ];
    expect(transactionImportFocus(entries, "mb").newCount).toBe(0);
  });

  it("names the button only when every group lands on one depot", () => {
    const entries = [row({ duplicateOnAccountIds: [] })];
    expect(
      transactionImportCommitFocus(
        { "Volksbank Depot": "mb" },
        accounts,
        entries,
      ),
    ).toEqual({ account: accounts[0], newCount: 1 });
    expect(
      transactionImportCommitFocus(
        { "Volksbank Depot": "mb", Other: "nb" },
        accounts,
        entries,
      ),
    ).toBeNull();
  });

  it("relabels a first-guess skip when another depot does not have the trade", () => {
    const skipped = row({
      status: "skipped",
      willImport: false,
      duplicateOnAccountIds: ["mb"],
      flags: [{ code: "duplicate_existing", message: "already" }],
    });
    expect(transactionImportFocus([skipped], "nb")).toMatchObject({
      newCount: 1,
      duplicateCount: 0,
    });
    expect(transactionImportFocus([skipped], "mb")).toMatchObject({
      newCount: 0,
      duplicateCount: 1,
    });
    expect(rowViewForAccount(skipped, "nb")).toMatchObject({
      status: "clean",
      willImport: true,
      flags: [],
    });
    expect(rowViewForAccount(skipped, "mb").status).toBe("skipped");
  });

  it("drops the account-link note once a depot is chosen", () => {
    const linked = row({
      status: "info",
      willImport: true,
      flags: [{ code: "info_workbook_account", message: "link" }],
    });
    expect(rowViewForAccount(linked, "nb")).toMatchObject({
      status: "clean",
      willImport: true,
      flags: [],
    });
    expect(rowViewForAccount(linked, null).status).toBe("info");
  });

  it("keeps a ticker note after the account link is resolved", () => {
    const skipped = row({
      status: "skipped",
      willImport: false,
      duplicateOnAccountIds: ["mb"],
      flags: [
        { code: "duplicate_existing", message: "already" },
        { code: "info_workbook_account", message: "link" },
        { code: "info_ticker_inferred", message: "inferred" },
      ],
    });
    expect(rowViewForAccount(skipped, "nb")).toMatchObject({
      status: "info",
      willImport: true,
      flags: [{ code: "info_ticker_inferred", message: "inferred" }],
    });
  });

  it("does not clear a suspicious row when the account link is resolved", () => {
    const suspicious = row({
      status: "suspicious",
      willImport: false,
      flags: [
        { code: "suspicious_zero_qty", message: "qty" },
        { code: "info_account_assignment_required", message: "link" },
      ],
    });
    expect(rowViewForAccount(suspicious, "nb")).toMatchObject({
      status: "suspicious",
      willImport: false,
      flags: [{ code: "suspicious_zero_qty", message: "qty" }],
    });
  });

  it("strips the workbook account key from a row summary", () => {
    expect(
      summaryWithoutWorkbookAccount("Buy · 10 · Volksbank Depot", [
        "Volksbank Depot",
      ]),
    ).toBe("Buy · 10");
    expect(
      summaryWithoutWorkbookAccount("sell · 8000.5 EUR · Nord · Depot", [
        "Volksbank Depot",
        "Nord · Depot",
      ]),
    ).toBe("sell · 8000.5 EUR");
  });

  it("splits a booked trade into side and amount", () => {
    expect(splitImportTradeLine("sell · 8000.5 EUR")).toEqual({
      type: "sell",
      amountEur: 8000.5,
    });
    expect(splitImportTradeLine("buy · -11000.5 EUR")).toEqual({
      type: "buy",
      amountEur: -11000.5,
    });
    expect(splitImportTradeLine("sell · 8000.5 EUR · Nord · Depot")).toEqual({
      type: "sell",
      amountEur: null,
    });
    expect(splitImportTradeLine("2 for 1")).toEqual({
      type: null,
      amountEur: null,
    });
  });
});
