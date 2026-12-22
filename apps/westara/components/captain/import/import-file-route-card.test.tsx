import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import {
  ImportFileRouteCard,
  type ImportFileRouteCardCopy,
} from "@/components/captain/import/import-file-route-card";

const COPY: ImportFileRouteCardCopy = {
  ambiguousTitle: "Where does this file belong?",
  ambiguousDetail: (fileName) =>
    `Could not tell automatically for ${fileName}. Choose how to open it:`,
  openAsBroker: "Broker activity",
  openAsBank: "Bank statement",
  unsupportedPdfTitle: "PDF files cannot be imported directly",
  unsupportedPdfDetail:
    "Export transactions as CSV or CAMT (XML) from your bank or broker instead.",
  unsupportedSheetTitle: "Save spreadsheets as CSV first",
  unsupportedSheetDetail: (fileName) =>
    `Open ${fileName} in Excel or Numbers, export it as CSV, and drop it here.`,
  unsupportedOtherTitle: "This file type isn’t supported",
  unsupportedOtherDetail:
    "Drop a broker CSV, Westara JSON, or a bank statement (CSV, CAMT XML, or ZIP).",
  showExportSteps: "How to export",
  dismiss: "Dismiss",
};

describe("ImportFileRouteCard", () => {
  it("renders a two-choice disambiguation card for ambiguous files", () => {
    const html = renderToStaticMarkup(
      createElement(ImportFileRouteCard, {
        kind: "ambiguous",
        fileName: "export-2026.csv",
        copy: COPY,
        onChooseLane: vi.fn(),
        onDismiss: vi.fn(),
      }),
    );

    expect(html).toContain('data-testid="import-ambiguous-route-card"');
    expect(html).toContain('data-testid="import-route-choose-portfolio"');
    expect(html).toContain('data-testid="import-route-choose-cash"');
    expect(html).toContain("export-2026.csv");
    expect(html).toContain("Broker activity");
    expect(html).toContain("Bank statement");
  });

  it("renders tailored guidance and export guide action for unsupported PDF and Excel files", () => {
    const pdfHtml = renderToStaticMarkup(
      createElement(ImportFileRouteCard, {
        kind: "unsupported",
        fileName: "Kontoauszug.pdf",
        reason: "pdf",
        copy: COPY,
        onShowExportGuide: vi.fn(),
        onDismiss: vi.fn(),
      }),
    );
    expect(pdfHtml).toContain('data-testid="import-unsupported-file-card"');
    expect(pdfHtml).toContain("PDF files cannot be imported directly");
    expect(pdfHtml).toContain("How to export");

    const sheetHtml = renderToStaticMarkup(
      createElement(ImportFileRouteCard, {
        kind: "unsupported",
        fileName: "depot.xlsx",
        reason: "spreadsheet",
        copy: COPY,
        onShowExportGuide: vi.fn(),
        onDismiss: vi.fn(),
      }),
    );
    expect(sheetHtml).toContain("Save spreadsheets as CSV first");
    expect(sheetHtml).toContain("depot.xlsx");
  });
});
