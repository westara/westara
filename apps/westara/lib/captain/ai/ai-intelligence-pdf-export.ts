/** Client-safe PDF export for AI Intelligence — shared report chrome pipeline. */

import {
  AI_INTELLIGENCE_DISCLAIMER,
  AI_INTELLIGENCE_DISCLAIMER_DE,
  type BudgetIntelligenceResult,
  CAPTAIN_VERDICT_LABELS,
  CAPTAIN_VERDICT_LABELS_DE,
  type StockIntelligenceResult,
} from "@/lib/captain/ai/ai-intelligence-shared";
import {
  reportPdfBlobFromDoc,
  reportPdfContentWidth,
  reportPdfDrawFooters,
  reportPdfDrawHeader,
  reportPdfDrawSectionTitle,
  reportPdfHairline,
  reportPdfSetRgb,
} from "@/lib/captain/reports/pdf/report-pdf-chrome";
import {
  exportReportPdfBuild,
  reportPdfAttachDebugMeta,
  runReportPdfBuild,
} from "@/lib/captain/reports/pdf/report-pdf-pipeline";
import {
  type ReportPdfResult,
  reportPdfFail,
} from "@/lib/captain/reports/pdf/report-pdf-result-shared";
import {
  REPORT_PDF_INK,
  REPORT_PDF_MARGIN,
  REPORT_PDF_MUTED,
  type ReportPdfBuild,
  type ReportPdfChromeLabels,
  reportPdfSafeText,
} from "@/lib/captain/reports/pdf/report-pdf-shared";
import {
  firstValidationFailure,
  validateReportPdfChromeLabels,
  validateReportPdfLocale,
} from "@/lib/captain/reports/pdf/report-pdf-validate-shared";
import type { CaptainLocale } from "@/lib/i18n/config";

export type IntelligencePdfKind = "budget" | "stock";

export type IntelligencePdfInput = {
  kind: IntelligencePdfKind;
  captainName: string;
  budget?: BudgetIntelligenceResult;
  stocks?: StockIntelligenceResult[];
  locale?: CaptainLocale;
  generatedAt?: Date;
};

function intelligenceChromeLabels(
  locale: CaptainLocale,
): ReportPdfChromeLabels {
  const isDe = locale === "de";
  return {
    brand: isDe ? "KI-Marktintelligenz" : "AI Market Intelligence",
    confidential: isDe ? "Vertraulich" : "Confidential",
    personalData: isDe ? "Personenbezogene Daten" : "Personal data",
    generatedTemplate: isDe ? "Erstellt {date}" : "Generated {date}",
    footer: isDe
      ? "Kein Finanzrat · Nur zu Bildungs- und Demo-Zwecken"
      : "Not financial advice · Educational / demo use",
    footerSecondary: isDe
      ? "Du bestätigst jeden Trade"
      : "You confirm every trade",
    pageOf: isDe ? "Seite {page} von {total}" : "Page {page} of {total}",
    showingOf: isDe
      ? "Zeige {shown} von {total}"
      : "Showing {shown} of {total}",
    truncatedCsvHint: isDe
      ? "Vollständige Liste in der App"
      : "Full list in the app",
    refTemplate: "Ref {ref}",
  };
}

function ensureContentSpace(
  doc: import("jspdf").jsPDF,
  y: number,
  needMm: number,
): number {
  if (y + needMm <= 270) return y;
  doc.addPage();
  return 18;
}

function writeWrapped(
  doc: import("jspdf").jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight = 4.5,
): number {
  const clean = reportPdfSafeText(text);
  if (!clean) return y;
  const lines = doc.splitTextToSize(clean, maxWidth) as string[];
  let cy = y;
  for (const line of lines) {
    cy = ensureContentSpace(doc, cy, lineHeight + 2);
    doc.text(line, x, cy);
    cy += lineHeight;
  }
  return cy;
}

export async function buildIntelligencePdf(
  input: IntelligencePdfInput,
): Promise<ReportPdfResult> {
  const kind = "intelligence" as const;
  const locale = input.locale ?? "en";
  const labels = intelligenceChromeLabels(locale);

  const validation = firstValidationFailure(
    validateReportPdfLocale(locale, kind),
    validateReportPdfChromeLabels(labels, kind),
  );
  if (validation) return validation;

  const hasBudget = input.kind === "budget" && Boolean(input.budget);
  const hasStocks = input.kind === "stock" && (input.stocks?.length ?? 0) > 0;
  if (!hasBudget && !hasStocks) {
    return reportPdfFail("empty_rows", "No intelligence content to export", {
      kind,
    });
  }

  const rowCount = input.kind === "budget" ? 1 : (input.stocks?.length ?? 0);

  return runReportPdfBuild(
    {
      kind,
      locale,
      rowCount,
    },
    async () => renderIntelligencePdf(input, labels),
  );
}

async function renderIntelligencePdf(
  input: IntelligencePdfInput,
  labels: ReportPdfChromeLabels,
): Promise<ReportPdfBuild> {
  const { jsPDF } = await import("jspdf");
  const locale = input.locale ?? "en";
  const isDe = locale === "de";
  const generatedAt = input.generatedAt ?? new Date();
  const disclaimer = isDe
    ? AI_INTELLIGENCE_DISCLAIMER_DE
    : AI_INTELLIGENCE_DISCLAIMER;
  const recTitle = isDe ? "Empfehlungen" : "Recommendations";
  const title =
    input.kind === "budget"
      ? isDe
        ? "Haushalts-Szenarien"
        : "Household scenarios"
      : isDe
        ? "Aktien-Intelligenz"
        : "Stock intelligence";
  const verdictLabels = isDe
    ? CAPTAIN_VERDICT_LABELS_DE
    : CAPTAIN_VERDICT_LABELS;

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const contentWidth = reportPdfContentWidth(doc);
  const stamp = generatedAt.toISOString().slice(0, 10);
  const filename = `captain-intelligence-${input.kind}-${stamp}.pdf`;

  let y = await reportPdfDrawHeader(doc, {
    title,
    periodLabel: stamp,
    captainName: input.captainName,
    documentRef: `intelligence-${input.kind}-${stamp}`,
    generatedAt,
    locale,
    labels,
  });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
  y = writeWrapped(doc, disclaimer, REPORT_PDF_MARGIN, y, contentWidth, 3.6);
  y += 4;

  if (input.kind === "budget" && input.budget) {
    const budget = input.budget;
    y = reportPdfDrawSectionTitle(
      doc,
      reportPdfSafeText(budget.headline),
      REPORT_PDF_MARGIN,
      y,
    );
    reportPdfHairline(
      doc,
      REPORT_PDF_MARGIN,
      y,
      REPORT_PDF_MARGIN + contentWidth,
    );
    y += 4;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    reportPdfSetRgb(doc, "text", REPORT_PDF_INK);
    for (const line of budget.summaryMarkdown.split("\n")) {
      const clean = line.replace(/^#+\s*/, "").replace(/\*\*/g, "");
      if (!clean.trim()) {
        y += 2;
        continue;
      }
      y = writeWrapped(doc, clean, REPORT_PDF_MARGIN, y, contentWidth, 4.2);
    }

    if (budget.recommendations.length > 0) {
      y += 4;
      y = reportPdfDrawSectionTitle(doc, recTitle, REPORT_PDF_MARGIN, y);
      reportPdfHairline(
        doc,
        REPORT_PDF_MARGIN,
        y,
        REPORT_PDF_MARGIN + contentWidth,
      );
      y += 3;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      reportPdfSetRgb(doc, "text", REPORT_PDF_INK);
      for (const rec of budget.recommendations) {
        y = writeWrapped(
          doc,
          `• ${rec}`,
          REPORT_PDF_MARGIN,
          y,
          contentWidth,
          4.2,
        );
      }
    }
  }

  if (input.kind === "stock" && input.stocks?.length) {
    for (const stock of input.stocks) {
      y = ensureContentSpace(doc, y, 28);
      y = reportPdfDrawSectionTitle(
        doc,
        `${stock.symbol} — ${verdictLabels[stock.verdict]} (${stock.confidencePct}\u00a0%)`,
        REPORT_PDF_MARGIN,
        y,
      );
      reportPdfHairline(
        doc,
        REPORT_PDF_MARGIN,
        y,
        REPORT_PDF_MARGIN + contentWidth,
      );
      y += 3;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      reportPdfSetRgb(doc, "text", REPORT_PDF_INK);

      const riskLabel = isDe ? "Chance/Risiko" : "Risk/Reward";
      const sizeLabel = isDe ? "Empfohlene Größe" : "Suggested size";
      const ofEq = isDe ? "% der Aktien" : "% of equities";

      const lines = [
        stock.headline,
        `${riskLabel}: ${stock.riskRewardRatio}`,
        `${sizeLabel}: ${stock.suggestedPositionPct}${ofEq}`,
        ...stock.keyReasons.map((r) => `• ${r}`),
      ];
      for (const line of lines) {
        y = writeWrapped(doc, line, REPORT_PDF_MARGIN, y, contentWidth, 4.2);
      }
      y += 6;
    }
  }

  reportPdfDrawFooters(doc, labels);
  const built = reportPdfBlobFromDoc(doc, filename);
  return {
    blob: built.blob,
    filename: built.filename,
    byteLength: built.byteLength,
  };
}

/** Build + download. Returns structured result for UI/logging. */
export async function exportIntelligencePdf(
  input: IntelligencePdfInput,
): Promise<ReportPdfResult> {
  const result = await buildIntelligencePdf(input);
  const exported = exportReportPdfBuild(result);
  if (exported.ok) reportPdfAttachDebugMeta(exported.meta);
  return exported;
}
