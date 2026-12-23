import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { BankCsvAccountDestination } from "@/components/captain/intelligence/bank-csv-save-panel";
import { BankCsvUploadPanel } from "@/components/captain/intelligence/bank-csv-upload-panel";
import type { BankCsvImportView } from "@/hooks/use-bank-csv-import";

function makeBaseImp(
  overrides: Record<string, unknown> = {},
): BankCsvImportView {
  return {
    formatLocale: "de-DE",
    isMobile: false,
    inModal: true,
    result: null,
    readProblems: null,
    parseSummary: null,
    printedBalance: null,
    effectiveIntegrity: null,
    isParsingFile: false,
    loading: false,
    loadingMessage: null,
    dragOver: false,
    isAnalyzingDups: false,
    impactError: false,
    activeDupAnalysis: null,
    effectiveMergeMode: "add",
    mergeMode: "add",
    includeExpenses: true,
    includeIncome: true,
    excludeAccountTransfers: false,
    expenseRowCount: 0,
    incomeRowCount: 0,
    transferRowCount: 0,
    saveOptionsOpen: false,
    setSaveOptionsOpen: () => {},
    fleetCashEligibility: { eligible: false, reason: "no_closing" },
    updateFleetCash: false,
    takesPrintedBalance: false,
    fleetCashChange: null,
    crossAccountWarning: null,
    savePlanSummary: { monthCount: 1, transactionCount: 1 },
    fileAccountHint: null,
    creatingFromFile: false,
    createFromFileDraft: null,
    importAccountId: "acc-1",
    bankImportAccountOptions: [
      { id: "acc-1", name: "Giro", accountType: "bank_cash" },
    ],
    ibanGate: { ok: true },
    savePlan: {
      groups: [],
      skippedExpenseCount: 0,
      skippedIncomeCount: 0,
      excludedTransferCount: 0,
    },
    copy: {
      uploadStepLabel: "Hochladen",
      uploadAria: "Kontoauszug hochladen",
      dropzoneTitle: "Datei hier ablegen",
      dropzoneSubtitle: "Format wird automatisch erkannt",
      dropzoneFormatLine: "CSV · CAMT",
      dropzoneLoading: "Wird analysiert…",
      chooseCsv: "Datei wählen",
      sampleCsv: "Beispieldatei",
      supportedFormatsLink: "Unterstützte Formate",
      fileGuide: {
        title: "",
        subtitle: "",
        formats: [],
        tips: [],
      },
      loading: {
        openingPreview: "Import-Vorschau wird geöffnet…",
        processingInBrowser: "Verarbeite im Browser…",
      },
      merge: {
        options: [],
        aria: "Merge",
        whenExistsLabel: "Wenn vorhanden",
        impactLabel: "Was passiert",
        impactChecking: "Prüfe, was sich ändert…",
        impactError: "Fehler",
        impactRetry: "Neu versuchen",
        impactKpiAdd: "Neu",
        impactKpiSkip: "Überspringen",
        impactKpiOpenBanking: "Schon von Holen",
        impactKpiSaved: "Schon gespeichert",
        impactKpiRemove: (c: string) => c,
        hint: () => "",
        impact: () => "",
      },
      saveSection: {
        title: "Speichern",
        optionsToggle: "Optionen",
        optionsSummary: () => "Standard",
        months: "Monat",
        spending: "Ausgaben",
        income: "Einnahmen",
        transfers: "Kontotransfers",
        outflows: (n: number) => String(n),
        inflowsReceived: (n: number) => String(n),
        transfersSkipped: (n: number) => String(n),
        transfersSkippedPlural: (n: number) => String(n),
        labelPlaceholder: "",
        labelLabel: "Notiz",
        fleetCashLabel: "Bargeld",
        fleetCashHint: "",
        fleetCashHintAria: "",
      },
    },
    ...overrides,
  } as unknown as BankCsvImportView;
}

describe("Import preview loading indicator (353224114)", () => {
  it("renders a dedicated preview loading indicator while opening/parsing", () => {
    const html = renderToStaticMarkup(
      createElement(BankCsvUploadPanel, {
        imp: makeBaseImp({ isParsingFile: true, loading: true }),
        inModal: true,
        showStepLabel: false,
      }),
    );
    expect(html).toContain('data-testid="bank-import-preview-loading"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("Import-Vorschau wird geöffnet…");
    expect(html).toContain("Verarbeite im Browser…");
    expect(html).not.toContain("Datei wählen");
  });

  it("shows the active loadingMessage when parsing a specific file type", () => {
    const html = renderToStaticMarkup(
      createElement(BankCsvUploadPanel, {
        imp: makeBaseImp({
          isParsingFile: true,
          loading: true,
          loadingMessage: "CAMT-Auszug wird entpackt…",
        }),
        inModal: true,
        showStepLabel: false,
      }),
    );
    expect(html).toContain('data-testid="bank-import-preview-loading"');
    expect(html).toContain("CAMT-Auszug wird entpackt…");
  });

  it("shows a visible loading indicator in BankCsvAccountDestination while checking duplicates", () => {
    const html = renderToStaticMarkup(
      createElement(BankCsvAccountDestination, {
        imp: makeBaseImp({
          result: { rows: [] },
          isAnalyzingDups: true,
        }),
      }),
    );
    expect(html).toContain('data-testid="bank-import-impact-loading"');
    expect(html).toContain("Prüfe, was sich ändert…");
  });
});
