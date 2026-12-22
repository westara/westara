/** Client-safe Konto statement PDF — jsPDF on the shared report chrome. */

import type { AccountStatementDocument } from "@/lib/captain/accounts/account-statement-shared";
import { accountStatementFilename } from "@/lib/captain/accounts/account-statement-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import {
  type JsPdfDoc,
  reportPdfAutoTable,
  reportPdfBlobFromDoc,
  reportPdfDrawFooters,
  reportPdfDrawHeader,
  reportPdfDrawKpiStrip,
  reportPdfDrawSectionTitle,
  reportPdfSetMoneyFont,
  reportPdfSetRgb,
  reportPdfSetSansFont,
} from "@/lib/captain/reports/pdf/report-pdf-chrome";
import { runReportPdfBuild } from "@/lib/captain/reports/pdf/report-pdf-pipeline";
import type { ReportPdfResult } from "@/lib/captain/reports/pdf/report-pdf-result-shared";
import {
  REPORT_PDF_BRASS,
  REPORT_PDF_INK,
  REPORT_PDF_MARGIN,
  REPORT_PDF_MUTED,
  REPORT_PDF_NEGATIVE,
  REPORT_PDF_PAPER,
  type ReportPdfChromeLabels,
  type ReportPdfKpiItem,
  reportPdfFormatEur,
  reportPdfFormatSignedEur,
  reportPdfSafeText,
} from "@/lib/captain/reports/pdf/report-pdf-shared";
import {
  firstValidationFailure,
  validateReportPdfChromeLabels,
  validateReportPdfLocale,
  validateRequiredLabelKeys,
} from "@/lib/captain/reports/pdf/report-pdf-validate-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

export type AccountStatementPdfLabels = ReportPdfChromeLabels & {
  title: string;
  opening: string;
  closing: string;
  inflow: string;
  outflow: string;
  net: string;
  movements: string;
  colDate: string;
  colText: string;
  colAmount: string;
  colBalance: string;
  empty: string;
  snapshotNote: string;
  importedNote: string;
  loanPrincipal: string;
  loanPrincipalHint: string;
};

export type AccountStatementPdfInput = {
  statement: AccountStatementDocument;
  /** Already formatted period, shown at the right of the title. */
  periodLabel: string;
  generatedAt?: Date;
  locale: CaptainLocale;
  labels: AccountStatementPdfLabels;
};

const LABEL_KEYS = [
  "title",
  "opening",
  "closing",
  "inflow",
  "outflow",
  "net",
  "movements",
  "colDate",
  "colText",
  "colAmount",
  "colBalance",
  "empty",
  "snapshotNote",
  "importedNote",
  "loanPrincipal",
  "loanPrincipalHint",
] as const;

export async function buildAccountStatementPdf(
  input: AccountStatementPdfInput,
): Promise<ReportPdfResult> {
  const kind = "account_statement" as const;
  const validation = firstValidationFailure(
    validateReportPdfLocale(input.locale, kind),
    validateReportPdfChromeLabels(input.labels, kind),
    validateRequiredLabelKeys(
      input.labels as unknown as Record<string, unknown>,
      [...LABEL_KEYS],
      kind,
    ),
  );
  if (validation) return validation;
  return runReportPdfBuild(
    {
      kind,
      locale: input.locale,
      rowCount: input.statement.rows.length,
    },
    async () => renderAccountStatementPdf(input),
  );
}

async function renderAccountStatementPdf(
  input: AccountStatementPdfInput,
): Promise<
  import("@/lib/captain/reports/pdf/report-pdf-shared").ReportPdfBuild
> {
  const { jsPDF } = await import("jspdf");
  const statement = input.statement;
  const labels = input.labels;
  const locale = input.locale;
  const formatLocale = formatLocaleForUiLocale(locale);
  const currency = statement.currency;
  const money = (value: number) =>
    reportPdfFormatEur(value, locale, true, currency);
  const signed = (value: number) =>
    reportPdfFormatSignedEur(value, locale, true, currency);
  const when = (iso: string) =>
    reportPdfSafeText(formatDate(iso, formatLocale));

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const filename = accountStatementFilename(
    statement.accountSlug,
    statement.periodStart,
    statement.periodEnd,
  );
  const subtitle = [
    statement.accountName,
    currency,
    statement.institutionName ?? "",
    statement.ibanMasked ?? "",
  ].filter((part) => part.trim().length > 0);

  let y = await reportPdfDrawHeader(doc, {
    title: labels.title,
    periodLabel: input.periodLabel,
    captainName: statement.captainName,
    subtitleParts: subtitle,
    documentRef: filename.replace(/\.pdf$/i, ""),
    generatedAt: input.generatedAt ?? new Date(),
    locale,
    labels,
  });

  if (statement.presentation === "ledger") {
    y = drawBalancePair(doc, y, [
      {
        label: labels.opening,
        value: money(statement.opening),
        signed: statement.opening,
      },
      {
        label: labels.closing,
        value: money(statement.closing),
        signed: statement.closing,
      },
    ]);
  }

  const kpis: ReportPdfKpiItem[] = [
    { label: labels.inflow, value: money(statement.inflow) },
    { label: labels.outflow, value: money(statement.outflow) },
    { label: labels.net, value: signed(statement.net), signed: statement.net },
  ];
  y = reportPdfDrawKpiStrip(doc, y, kpis);

  if (
    statement.presentation === "activity" &&
    statement.loanPrincipal != null
  ) {
    y = drawBalancePair(doc, y, [
      {
        label: labels.loanPrincipal,
        value: money(statement.loanPrincipal),
        signed: null,
        hint: labels.loanPrincipalHint,
      },
    ]);
  }

  y = drawNotes(doc, y, statement, labels);

  y = reportPdfDrawSectionTitle(doc, labels.movements, REPORT_PDF_MARGIN, y);
  if (statement.rows.length === 0) {
    reportPdfSetSansFont(doc, "normal");
    doc.setFontSize(9);
    reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
    doc.text(reportPdfSafeText(labels.empty), REPORT_PDF_MARGIN, y + 2);
  } else {
    const ledger = statement.presentation === "ledger";
    const head = ledger
      ? [[labels.colDate, labels.colText, labels.colAmount, labels.colBalance]]
      : [[labels.colDate, labels.colText, labels.colAmount]];
    const body = statement.rows.map((row) => {
      const cells = [
        when(row.date),
        reportPdfSafeText(row.text),
        signed(row.signedAmount),
      ];
      if (ledger && row.balance != null) cells.push(money(row.balance));
      return cells;
    });
    const amountIndex = 2;
    const balanceIndex = 3;
    await reportPdfAutoTable(doc, {
      startY: y,
      head,
      body,
      columnStyles: ledger
        ? {
            0: { cellWidth: 28 },
            [amountIndex]: { halign: "right", font: "courier", cellWidth: 32 },
            [balanceIndex]: { halign: "right", font: "courier", cellWidth: 36 },
          }
        : {
            0: { cellWidth: 28 },
            [amountIndex]: { halign: "right", font: "courier", cellWidth: 36 },
          },
    });
  }

  reportPdfDrawFooters(doc, labels);
  return reportPdfBlobFromDoc(doc, filename);
}

function drawBalancePair(
  doc: JsPdfDoc,
  y: number,
  cards: Array<{
    label: string;
    value: string;
    signed: number | null;
    hint?: string;
  }>,
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - REPORT_PDF_MARGIN * 2;
  const gap = cards.length > 1 ? 3 : 0;
  const colW = (contentWidth - gap * (cards.length - 1)) / cards.length;
  const height = cards.some((card) => card.hint) ? 24 : 22;
  cards.forEach((card, index) => {
    const x = REPORT_PDF_MARGIN + index * (colW + gap);
    reportPdfSetRgb(doc, "fill", REPORT_PDF_PAPER);
    doc.roundedRect(x, y, colW, height, 1.2, 1.2, "F");
    reportPdfSetRgb(doc, "fill", REPORT_PDF_BRASS);
    doc.rect(x, y, 1.1, height, "F");
    reportPdfSetSansFont(doc, "normal");
    doc.setFontSize(8);
    reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
    doc.text(card.label.toUpperCase(), x + 5, y + 7, { maxWidth: colW - 8 });
    const tone =
      card.signed != null && card.signed < 0
        ? REPORT_PDF_NEGATIVE
        : REPORT_PDF_INK;
    reportPdfSetRgb(doc, "text", tone);
    reportPdfSetMoneyFont(doc, "bold");
    doc.setFontSize(cards.length === 1 ? 14 : 12);
    doc.text(card.value, x + 5, y + 15, { maxWidth: colW - 8 });
    if (card.hint) {
      reportPdfSetSansFont(doc, "normal");
      doc.setFontSize(7);
      reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
      doc.text(card.hint, x + 5, y + 20, { maxWidth: colW - 8 });
    }
  });
  return y + height + 6;
}

function drawNotes(
  doc: JsPdfDoc,
  y: number,
  statement: AccountStatementDocument,
  labels: AccountStatementPdfLabels,
): number {
  const notes = [
    statement.snapshotDiffers ? labels.snapshotNote : "",
    statement.importedClosingDiffers ? labels.importedNote : "",
  ].filter((note) => note.trim().length > 0);
  if (notes.length === 0) return y;
  const width = doc.internal.pageSize.getWidth() - REPORT_PDF_MARGIN * 2;
  reportPdfSetSansFont(doc, "normal");
  doc.setFontSize(8);
  reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
  let cursor = y;
  for (const note of notes) {
    const lines = doc.splitTextToSize(
      reportPdfSafeText(note),
      width,
    ) as string[];
    doc.text(lines, REPORT_PDF_MARGIN, cursor);
    cursor += lines.length * 3.6;
  }
  return cursor + 2;
}
