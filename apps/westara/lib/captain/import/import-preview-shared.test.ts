import { describe, expect, it } from "vitest";

import type { ImportPreview, ImportSheetInfo } from "@/lib/captain/core/types";
import { filterParsedWorkbook } from "@/lib/captain/import/import-parser";
import {
  activityAlreadyInLogbookCount,
  applySheetSelection,
  buildSheetMap,
  buildTransactionImportIssue,
  canAdvanceFromInspect,
  canCommitImport,
  classifyImportIssue,
  defaultSelectedSheets,
  deriveSelectedSheets,
  hasAdvancedImportContent,
  importCommitLabelKey,
  isLogbookOnlyImport,
  resolveSelectedSheets,
  shouldSkipImportSheetReview,
  summarizeImportPreview,
} from "@/lib/captain/import/import-preview-shared";

function sheet(
  key: string,
  status: ImportSheetInfo["status"],
  rowCount: number,
): ImportSheetInfo {
  return {
    key,
    label: key,
    required: false,
    status,
    tabName: status === "missing" ? null : key,
    rowCount,
  };
}

function basePreview(overrides: Partial<ImportPreview> = {}): ImportPreview {
  return {
    accounts: 2,
    holdings: 3,
    transactions: 10,
    closedPositions: 0,
    dividends: 0,
    budgetEntries: 0,
    aumSnapshots: 0,
    momentumSignals: 0,
    sheetNames: ["Accounts", "Holdings", "Transactions"],
    sheets: [],
    summary: { blocking: 0, warnings: 0, info: 0, health: "ready" },
    warnings: [],
    errors: [],
    ...overrides,
  };
}

describe("import preview shared", () => {
  it("marks holdings sheet as found", () => {
    const sheets = buildSheetMap(["Accounts", "Holdings"], {
      accounts: 2,
      holdings: 3,
      transactions: 0,
      closedPositions: 0,
      dividends: 0,
      budgetEntries: 0,
      aumSnapshots: 0,
      momentumSignals: 0,
    });
    const holdings = sheets.find((s) => s.key === "holdings");
    expect(holdings?.status).toBe("found");
  });

  it("does not include accounts when only transactions are selected", () => {
    const sheets = buildSheetMap(["Accounts", "Transactions"], {
      accounts: 2,
      holdings: 0,
      transactions: 10,
      closedPositions: 0,
      dividends: 0,
      budgetEntries: 0,
      aumSnapshots: 0,
      momentumSignals: 0,
    });
    const filtered = filterParsedWorkbook(
      {
        sheetNames: ["Accounts", "Transactions"],
        accounts: [
          {
            name: "Volksbank Depot",
            slug: "volksbank-depot",
            accountType: "bank_portfolio",
            ownerLabel: "Primary",
            nativeCurrency: "EUR",
            sortOrder: 0,
          },
        ],
        holdings: [],
        transactions: [
          {
            accountName: "Volksbank Depot",
            symbol: "AAPL",
            transactionType: "buy",
            quantity: 1,
            price: 100,
            amount: 100,
            currency: "EUR",
            fxRate: 1,
            amountEur: 100,
            transactionDate: "2026-01-01",
            importHash: "abc",
            row: 2,
          },
        ],
        closedPositions: [],
        dividends: [],
        budgetEntries: [],
        aumSnapshots: [],
        momentumSignals: [],
        errors: [],
        warnings: [],
      },
      ["transactions"],
      sheets,
    );
    expect(filtered.accounts).toHaveLength(0);
    expect(filtered.transactions).toHaveLength(1);
  });

  it("derives activity + non-empty extras, skips accounts when activity present", () => {
    const sheets = buildSheetMap(
      ["Accounts", "Holdings", "Transactions", "Budget"],
      {
        accounts: 2,
        holdings: 3,
        transactions: 10,
        closedPositions: 0,
        dividends: 0,
        budgetEntries: 4,
        aumSnapshots: 0,
        momentumSignals: 0,
      },
    );
    // Content-driven: all non-empty except accounts (mapped via transactions).
    expect(deriveSelectedSheets(sheets)).toEqual([
      "holdings",
      "transactions",
      "budget",
    ]);
    expect(defaultSelectedSheets(sheets)).toEqual(deriveSelectedSheets(sheets));
    expect(hasAdvancedImportContent(sheets)).toBe(true);
  });

  it("derives activity only when only transactions has rows", () => {
    const sheets = buildSheetMap(["Accounts", "Holdings", "Transactions"], {
      accounts: 0,
      holdings: 0,
      transactions: 10,
      closedPositions: 0,
      dividends: 0,
      budgetEntries: 0,
      aumSnapshots: 0,
      momentumSignals: 0,
    });
    expect(deriveSelectedSheets(sheets)).toEqual(["transactions"]);
    expect(hasAdvancedImportContent(sheets)).toBe(false);
  });

  it("falls back to all non-empty tabs when activity tab is missing", () => {
    const sheets = buildSheetMap(["Accounts", "Holdings", "Budget"], {
      accounts: 2,
      holdings: 3,
      transactions: 0,
      closedPositions: 0,
      dividends: 0,
      budgetEntries: 4,
      aumSnapshots: 0,
      momentumSignals: 0,
    });
    const selected = deriveSelectedSheets(sheets);
    expect(selected).toContain("accounts");
    expect(selected).toContain("holdings");
    expect(selected).toContain("budget");
    expect(selected).not.toContain("transactions");
  });

  it("honors forced logbook / workbook selection overrides", () => {
    const sheets = buildSheetMap(
      ["Accounts", "Holdings", "Transactions", "Budget"],
      {
        accounts: 2,
        holdings: 3,
        transactions: 10,
        closedPositions: 0,
        dividends: 0,
        budgetEntries: 4,
        aumSnapshots: 0,
        momentumSignals: 0,
      },
    );
    expect(resolveSelectedSheets(sheets, "auto")).toEqual([
      "holdings",
      "transactions",
      "budget",
    ]);
    expect(resolveSelectedSheets(sheets, "logbook")).toEqual(["transactions"]);
    expect(resolveSelectedSheets(sheets, "workbook")).toEqual([
      "accounts",
      "holdings",
      "transactions",
      "budget",
    ]);
  });

  it("labels logbook-only imports", () => {
    expect(isLogbookOnlyImport(["transactions"])).toBe(true);
    expect(importCommitLabelKey(["transactions"])).toBe("commit.logbook");
    expect(importCommitLabelKey(["transactions", "holdings"])).toBe(
      "commit.fleet",
    );
  });

  it("requires server holdings ack when holdings tab is selected", () => {
    const preview = basePreview();
    const gate = canCommitImport(preview, {
      acknowledgeHoldingsSync: false,
      acknowledgeWarnings: true,
      selectedSheets: ["accounts", "transactions", "holdings"],
    });
    expect(gate.ok).toBe(false);
    expect(gate.reason?.key).toBe("confirmHoldingsSync");
  });

  it("allows import without holdings when holdings tab is deselected", () => {
    const preview = basePreview({ holdings: 0, transactions: 12 });
    preview.summary = summarizeImportPreview(preview);
    const selected = ["transactions"] as const;
    const gate = canCommitImport(preview, {
      acknowledgeHoldingsSync: true,
      acknowledgeWarnings: true,
      selectedSheets: [...selected],
    });
    expect(gate.ok).toBe(true);
  });

  it("filters transaction warnings when transactions tab is deselected", () => {
    const preview = basePreview({
      transactions: 5,
      errors: [
        {
          tab: "Transactions",
          row: 2,
          message: "Missing Symbol",
        },
      ],
    });
    preview.sheets = buildSheetMap(["Accounts", "Holdings", "Transactions"], {
      accounts: 2,
      holdings: 3,
      transactions: 5,
      closedPositions: 0,
      dividends: 0,
      budgetEntries: 0,
      aumSnapshots: 0,
      momentumSignals: 0,
    });
    const selected = ["holdings"] as const;
    const selectedSheets = [...selected];
    const scoped = applySheetSelection(preview, selectedSheets);
    expect(scoped.errors).toHaveLength(0);
    expect(
      canAdvanceFromInspect(preview, selectedSheets).ok ||
        canCommitImport(preview, {
          acknowledgeHoldingsSync: true,
          acknowledgeWarnings: true,
          selectedSheets,
        }).ok,
    ).toBe(true);
  });

  it("classifies holdings parse errors as blocking", () => {
    expect(
      classifyImportIssue({
        tab: "Holdings",
        row: 4,
        message: "Invalid quantity",
      }),
    ).toBe("blocking");
  });

  it("names missing transaction fields and shows found values", () => {
    const issue = buildTransactionImportIssue({
      accountName: "Brokerage",
      symbol: undefined,
      typeRaw: "Buy",
      hasTransactionType: true,
      transactionDate: undefined,
      dateRaw: "",
      knownAccounts: ["Brokerage", "Main Bank"],
    });
    expect(issue.message).toBe("Missing Symbol, Date");
    expect(issue.detail).toContain("Brokerage");
    expect(issue.detail).toContain("Buy");
    expect(issue.fix).toContain("Date");
  });

  it("explains unrecognized transaction types", () => {
    const issue = buildTransactionImportIssue({
      symbol: "AAPL",
      typeRaw: "Zinsen",
      hasTransactionType: false,
      transactionDate: "2026-01-01",
    });
    expect(issue.message).toContain("Unrecognized");
    expect(issue.message).toContain("Zinsen");
    expect(issue.fix).toContain("Kauf");
  });

  it("flags invalid date values separately from missing dates", () => {
    const issue = buildTransactionImportIssue({
      accountName: "Brokerage",
      symbol: "AAPL",
      typeRaw: "Sell",
      hasTransactionType: true,
      dateRaw: "not-a-date",
    });
    expect(issue.message).toContain("Invalid or unreadable Date");
    expect(issue.fix).toContain("DD.MM.YYYY");
  });

  it("skips review for an activity file, including a source account row", () => {
    const sheets = [
      sheet("accounts", "found", 1),
      sheet("transactions", "found", 3),
      sheet("holdings", "missing", 0),
    ];
    expect(
      shouldSkipImportSheetReview({
        needsColumnMapping: false,
        sheets,
        blockingCount: 0,
      }),
    ).toBe(true);
    expect(
      shouldSkipImportSheetReview({
        needsColumnMapping: false,
        sheets,
        blockingCount: 0,
        scope: "logbook",
      }),
    ).toBe(true);
  });

  it("keeps review for workbook tabs, a column map, blocking issues, or workbook scope", () => {
    const activity = [sheet("transactions", "found", 3)];
    expect(
      shouldSkipImportSheetReview({
        needsColumnMapping: false,
        sheets: [...activity, sheet("holdings", "found", 2)],
        blockingCount: 0,
      }),
    ).toBe(false);
    expect(
      shouldSkipImportSheetReview({
        needsColumnMapping: false,
        sheets: [...activity, sheet("budget", "found", 4)],
        blockingCount: 0,
      }),
    ).toBe(false);
    expect(
      shouldSkipImportSheetReview({
        needsColumnMapping: true,
        sheets: activity,
        blockingCount: 0,
      }),
    ).toBe(false);
    expect(
      shouldSkipImportSheetReview({
        needsColumnMapping: false,
        sheets: activity,
        blockingCount: 1,
      }),
    ).toBe(false);
    expect(
      shouldSkipImportSheetReview({
        needsColumnMapping: false,
        sheets: activity,
        blockingCount: 0,
        scope: "workbook",
      }),
    ).toBe(false);
    expect(
      shouldSkipImportSheetReview({
        needsColumnMapping: false,
        sheets: [sheet("accounts", "found", 1)],
        blockingCount: 0,
      }),
    ).toBe(false);
  });

  it("counts logbook duplicates only when nothing else will import", () => {
    const duplicates = basePreview({
      accounts: 1,
      holdings: 0,
      transactions: 0,
      rowManifest: [
        {
          sheet: "transactions",
          row: 2,
          status: "skipped",
          flags: [],
          summary: "already in the logbook",
          willImport: false,
        },
      ],
      transactionDuplicates: {
        workbook: 1,
        existing: 2,
        manual: 0,
        importable: 0,
      },
    });
    expect(activityAlreadyInLogbookCount(duplicates)).toBe(2);

    const fresh = basePreview({
      transactions: 2,
      transactionDuplicates: {
        workbook: 0,
        existing: 1,
        manual: 0,
        importable: 2,
      },
    });
    expect(activityAlreadyInLogbookCount(fresh)).toBe(0);
  });
});
