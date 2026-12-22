import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type {
  ImportPersistResult,
  ImportPreview,
} from "@/lib/captain/core/types";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children?: ReactNode }) =>
    createElement("a", { href }, children),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: () => undefined }),
}));

vi.mock("@/hooks/use-format-base-money", () => ({
  useFormatBaseMoney: () => ({ money: (value: number) => String(value) }),
}));

vi.mock("@/hooks/use-format-locale", () => ({
  useFormatLocale: () => "en-GB",
}));

vi.mock("@/lib/captain/fleet/fleet-actions", () => ({
  refreshFleetPrices: () => undefined,
}));

vi.mock("@/hooks/use-import-copy", () => ({
  useImportCopy: () => ({
    formatCount: (count: number) => String(count),
    portfolioResult: {
      title: "Import complete",
      nothingTitle: "Nothing imported",
      addedLabel: () => "new activity rows",
      skippedLabel: () => "already there, skipped",
      removedLabel: () => "positions removed",
      unknownAccountLabel: () => "account not on your list",
      missingFxLabel: () => "no exchange rate",
      errorsLabel: () => "rows not imported",
      yearNew: "Year-end new",
      yearUpdated: "Year-end updated",
      yearSkipped: "Year-end skipped",
    },
    success: {
      stats: {
        transactionsImported: "Imported",
        duplicatesSkipped: "Skipped",
        accounts: "Accounts",
        holdingsTab: "Holdings",
      },
      importComplete: "Import complete",
      logbookImported: "Logbook imported",
      combinedMessage: "Combined",
      logbookMessage: "Logbook message",
      openBridge: "Open overview",
      viewLogbook: "View logbook",
      aumUpdated: (value: string) => value,
      stalePositionsRemoved: () => "removed",
      yearEndTitle: "Year-end",
      yearEndSummary: () => "summary",
      viewFleet: "View Holdings",
      yearEndAum: "Year-end AUM",
      refreshPrices: "Refresh prices",
      footer: (name: string) => name,
      defaultFilename: "import.xlsx",
    },
  }),
}));

import { ImportSuccessPanel } from "./import-success-panel";

function persist(
  patch: Partial<ImportPersistResult["counts"]> & {
    errors?: ImportPersistResult["errors"];
  },
): ImportPersistResult {
  return {
    totalAum: 0,
    errors: patch.errors ?? [],
    counts: {
      accounts: 1,
      holdings: 0,
      holdingsRemoved: 0,
      transactions: patch.transactions ?? 0,
      transactionsSkipped: patch.transactionsSkipped ?? 0,
      closedPositions: 0,
      dividends: 0,
      budgetEntries: 0,
      aumSnapshots: 0,
      momentumSignals: 0,
      rowsSkippedUnknownAccount: patch.rowsSkippedUnknownAccount ?? 0,
      rowsSkippedMissingFx: patch.rowsSkippedMissingFx ?? 0,
    },
  };
}

const preview = { fileName: "book.xlsx" } as ImportPreview;

function htmlFor(result: ImportPersistResult) {
  return renderToStaticMarkup(
    createElement(ImportSuccessPanel, { preview, persist: result }),
  );
}

describe("ImportSuccessPanel live region", () => {
  it("uses an alert role when persist errors remain after imported rows", () => {
    const html = htmlFor(
      persist({
        transactions: 2,
        errors: [{ tab: "transactions", row: 2, message: "unreadable" }],
      }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("Import complete");
    expect(html).toContain("rows not imported");
  });

  it("uses a status role for a warning skip and a plain success", () => {
    const warning = htmlFor(
      persist({ transactions: 2, rowsSkippedUnknownAccount: 1 }),
    );
    expect(warning).toContain('role="status"');
    expect(warning).not.toContain('role="alert"');

    const success = htmlFor(persist({ transactions: 2 }));
    expect(success).toContain('role="status"');
    expect(success).toContain("Logbook imported");
  });

  it("uses an alert role when nothing was imported", () => {
    const html = htmlFor(
      persist({ transactions: 0, rowsSkippedUnknownAccount: 2 }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("Nothing imported");
  });
});
