/** Client-safe household snapshot PDF — family wealth briefing. */

import {
  buildBriefingKpiStrip,
  formatSnapshotPeriodLabel,
  hasSnapshotYtdSignal,
  rankActivityForSnapshotPdf,
  rankHoldingsForSnapshotPdf,
  rankSpendCategoriesForSnapshotPdf,
  shouldSnapshotUseDetailPage,
} from "@/lib/captain/bridge/household-snapshot-briefing-shared";
import {
  canSharePdfFile,
  formatSnapshotAsOf,
  formatSnapshotDate,
  formatSnapshotEur,
  formatSnapshotPctUnsigned,
  type HouseholdSnapshotExportInput,
  type HouseholdSnapshotPdfLabels,
  hasHouseholdSnapshotSignal,
  hasNonZeroMoney,
  hasPositiveMoney,
  householdSnapshotFilename,
  pdfSafeText,
  resolveHeroMetric,
  resolveSnapshotLayout,
} from "@/lib/captain/bridge/household-snapshot-export-shared";
import {
  buildMonthPlanTableRows,
  drawCashflowTrend,
  drawHeroWithSpark,
  drawMomChip,
  drawMonthColumn,
  drawWealthColumn,
  metricRow,
} from "@/lib/captain/bridge/household-snapshot-pdf-draw";
import {
  type JsPdfDoc,
  REPORT_PDF_CONTENT_BOTTOM,
  REPORT_PDF_MARGIN,
  reportPdfAutoTable,
  reportPdfBlobFromDoc,
  reportPdfDrawFooters,
  reportPdfDrawHeader,
  reportPdfDrawKpiStrip,
  reportPdfDrawSectionTitle,
  reportPdfHairline,
  reportPdfSetRgb,
  reportPdfSetSansFont,
} from "@/lib/captain/reports/pdf/report-pdf-chrome";
import {
  exportReportPdfBuild,
  reportPdfAttachDebugMeta,
  runReportPdfBuild,
} from "@/lib/captain/reports/pdf/report-pdf-pipeline";
import type { ReportPdfResult } from "@/lib/captain/reports/pdf/report-pdf-result-shared";
import { reportPdfFail } from "@/lib/captain/reports/pdf/report-pdf-result-shared";
import {
  REPORT_PDF_MUTED,
  type ReportPdfBuild,
  type ReportPdfChromeLabels,
  type ReportPdfKpiItem,
  reportPdfFormatSignedEur,
} from "@/lib/captain/reports/pdf/report-pdf-shared";
import { validateReportPdfLocale } from "@/lib/captain/reports/pdf/report-pdf-validate-shared";

export { shouldSnapshotUseDetailPage } from "@/lib/captain/bridge/household-snapshot-briefing-shared";
export type {
  HouseholdSnapshotExportInput,
  HouseholdSnapshotHighlight,
  HouseholdSnapshotPdfLabels,
  HouseholdSnapshotTreasury,
  HouseholdSnapshotTrend,
} from "@/lib/captain/bridge/household-snapshot-export-shared";
export {
  hasHouseholdSnapshotSignal,
  householdSnapshotPdfLabelsFromCopy,
  resolveSnapshotLayout,
} from "@/lib/captain/bridge/household-snapshot-export-shared";

export type HouseholdSnapshotPdfBuild = ReportPdfBuild;

export type HouseholdSnapshotDelivery = "shared" | "downloaded";

async function ensureSnapshotPdfRoom(
  doc: JsPdfDoc,
  y: number,
  headerInput: Parameters<typeof reportPdfDrawHeader>[1],
  minRemainMm: number,
): Promise<number> {
  if (y <= REPORT_PDF_CONTENT_BOTTOM - minRemainMm) return y;
  doc.addPage();
  return reportPdfDrawHeader(doc, headerInput);
}

function chromeLabelsFromSnapshot(
  labels: HouseholdSnapshotPdfLabels,
): ReportPdfChromeLabels {
  return {
    brand: labels.brandSubtitle,
    confidential: labels.confidential,
    personalData: labels.personalData,
    generatedTemplate: labels.generatedTemplate,
    footer: labels.footer,
    footerSecondary: labels.footerSecondary,
    pageOf: labels.pageFooter,
    showingOf: "{shown}/{total}",
    truncatedCsvHint: "",
    refTemplate: labels.refTemplate,
  };
}

/**
 * Validate + render household snapshot PDF (structured result).
 * Safe for share, tests, and future email attach.
 */
export async function buildHouseholdSnapshotPdf(
  input: HouseholdSnapshotExportInput,
  labels: HouseholdSnapshotPdfLabels,
): Promise<ReportPdfResult> {
  const kind = "household_snapshot" as const;
  const localeFail = validateReportPdfLocale(input.locale, kind);
  if (localeFail) return localeFail;
  if (!hasHouseholdSnapshotSignal(input)) {
    return reportPdfFail("empty_rows", "No household snapshot signal", {
      kind,
    });
  }
  if (!labels.documentTitle?.trim() || !labels.footer?.trim()) {
    return reportPdfFail("invalid_labels", "Household PDF labels incomplete", {
      kind,
      details: {
        hasTitle: Boolean(labels.documentTitle?.trim()),
        hasFooter: Boolean(labels.footer?.trim()),
      },
    });
  }

  return runReportPdfBuild(
    {
      kind,
      locale: input.locale,
      rowCount: 1,
    },
    async () => renderHouseholdSnapshotPdf(input, labels),
  );
}

async function renderHouseholdSnapshotPdf(
  input: HouseholdSnapshotExportInput,
  labels: HouseholdSnapshotPdfLabels,
): Promise<ReportPdfBuild> {
  const { jsPDF } = await import("jspdf");

  const generatedAt = input.generatedAt ?? new Date();
  const layout = resolveSnapshotLayout(input);
  const locale = input.locale;
  const hero = resolveHeroMetric(input, layout, labels);
  const kpiStrip = buildBriefingKpiStrip(input, layout, labels);
  const filename = householdSnapshotFilename(input, labels);
  const detailPage = shouldSnapshotUseDetailPage(input, layout);
  const holdings = rankHoldingsForSnapshotPdf(input.allocationHoldings);
  const activity = rankActivityForSnapshotPdf(input.recentActivity);
  const topSpend = rankSpendCategoriesForSnapshotPdf(input.topSpendCategories);
  const chromeLabels = chromeLabelsFromSnapshot(labels);
  const periodLabel = formatSnapshotPeriodLabel(
    input.year,
    input.month,
    locale,
  );
  const documentRef = filename.replace(/\.pdf$/i, "");

  const subtitleParts: string[] = [];
  if (input.householdName?.trim()) {
    subtitleParts.push(pdfSafeText(input.householdName.trim()));
  }
  if (input.personScopeLabel?.trim()) {
    subtitleParts.push(pdfSafeText(input.personScopeLabel.trim()));
  }
  const marketAsOf = formatSnapshotAsOf(input.marketAsOf, locale, labels);
  if (marketAsOf) subtitleParts.push(marketAsOf);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - REPORT_PDF_MARGIN * 2;

  const headerInput = {
    title: labels.documentTitle,
    periodLabel,
    captainName: null as string | null,
    subtitleParts,
    documentRef,
    generatedAt,
    locale,
    labels: chromeLabels,
  };

  let y = await reportPdfDrawHeader(doc, headerInput);
  y = drawHeroWithSpark(doc, y, hero, input, layout, labels);

  if (kpiStrip.length > 0) {
    y = reportPdfDrawKpiStrip(doc, y, kpiStrip as ReportPdfKpiItem[]);
  }

  const showWealthCol =
    layout.showWealth &&
    ((layout.showTreasury && input.treasury != null) ||
      hasPositiveMoney(input.cashOnHand) ||
      hasNonZeroMoney(input.envelopeAvailable));
  const showMonthOnPage1 = layout.showHouseholdMonth && !detailPage;
  const dual = showWealthCol && showMonthOnPage1;
  const colGap = dual ? 8 : 0;
  const colWidth = dual ? (contentWidth - colGap) / 2 : contentWidth;
  const leftX = REPORT_PDF_MARGIN;
  const rightX = dual
    ? REPORT_PDF_MARGIN + colWidth + colGap
    : REPORT_PDF_MARGIN;
  let leftY = y;
  let rightY = y;

  if (showWealthCol) {
    leftY = drawWealthColumn(
      doc,
      input,
      layout,
      labels,
      leftX,
      leftY,
      colWidth,
      { includeFootnotes: !detailPage },
    );
  }

  if (showMonthOnPage1) {
    rightY = drawMonthColumn(
      doc,
      input,
      layout,
      labels,
      showWealthCol ? rightX : leftX,
      rightY,
      colWidth,
    );
  }

  y = Math.max(leftY, rightY, y);

  if (detailPage) {
    doc.addPage();
    y = await reportPdfDrawHeader(doc, headerInput);

    if (holdings.length > 0) {
      y = await ensureSnapshotPdfRoom(
        doc,
        y,
        headerInput,
        14 + holdings.length * 7,
      );
      y = reportPdfDrawSectionTitle(
        doc,
        labels.sectionHoldings,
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
      const holdingBody = holdings.map((row) => {
        const name =
          row.kind === "other"
            ? labels.holdingsOther
            : pdfSafeText(
                row.name?.trim() ? `${row.symbol} · ${row.name}` : row.symbol,
              );
        return [
          name,
          formatSnapshotEur(row.value, locale, false, input.baseCurrency),
          formatSnapshotPctUnsigned(row.pct, locale),
        ];
      });
      y = await reportPdfAutoTable(doc, {
        startY: y,
        pageBreak: "avoid",
        head: [[labels.colHolding, labels.colValue, labels.colWeight]],
        body: holdingBody,
        columnStyles: {
          0: { cellWidth: contentWidth * 0.5 },
          1: {
            halign: "right",
            cellWidth: contentWidth * 0.28,
            font: "courier",
            fontStyle: "bold",
          },
          2: {
            halign: "right",
            cellWidth: contentWidth * 0.22,
            font: "courier",
          },
        },
      });
    }

    if (layout.showHouseholdMonth) {
      const monthRows = buildMonthPlanTableRows(input, labels);
      if (monthRows.length > 0) {
        y = await ensureSnapshotPdfRoom(
          doc,
          y,
          headerInput,
          14 + monthRows.length * 7,
        );
        y = reportPdfDrawSectionTitle(
          doc,
          labels.sectionMonth,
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
        y = await reportPdfAutoTable(doc, {
          startY: y,
          pageBreak: "avoid",
          head: [["", labels.actual, labels.planned, labels.colOfPlan]],
          body: monthRows,
          columnStyles: {
            0: { cellWidth: contentWidth * 0.28 },
            1: {
              halign: "right",
              cellWidth: contentWidth * 0.24,
              font: "courier",
              fontStyle: "bold",
            },
            2: {
              halign: "right",
              cellWidth: contentWidth * 0.24,
              font: "courier",
            },
            3: {
              halign: "right",
              cellWidth: contentWidth * 0.24,
              font: "courier",
            },
          },
        });
      }

      const showSpendTable = topSpend.length > 1;
      if (
        !showSpendTable &&
        input.topExpenseCategory?.trim() &&
        hasPositiveMoney(input.topExpenseActual)
      ) {
        y = metricRow(
          doc,
          REPORT_PDF_MARGIN,
          contentWidth,
          y,
          labels.topCategory,
          formatSnapshotEur(
            input.topExpenseActual,
            locale,
            false,
            input.baseCurrency,
          ),
          pdfSafeText(input.topExpenseCategory.trim()),
        );
      }
      y = drawMomChip(doc, input, labels, REPORT_PDF_MARGIN, y, contentWidth);
      if (hasNonZeroMoney(input.contractsCommittedMonthly)) {
        y = metricRow(
          doc,
          REPORT_PDF_MARGIN,
          contentWidth,
          y,
          labels.committed,
          formatSnapshotEur(
            input.contractsCommittedMonthly,
            locale,
            false,
            input.baseCurrency,
          ),
        );
      }

      if (showSpendTable) {
        y = await ensureSnapshotPdfRoom(
          doc,
          y,
          headerInput,
          14 + topSpend.length * 7,
        );
        y = reportPdfDrawSectionTitle(
          doc,
          labels.topCategory,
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
        y = await reportPdfAutoTable(doc, {
          startY: y,
          pageBreak: "avoid",
          head: [[labels.colCategory, labels.colAmount]],
          body: topSpend.map((row) => [
            pdfSafeText(row.category),
            formatSnapshotEur(row.actual, locale, false, input.baseCurrency),
          ]),
          columnStyles: {
            0: { cellWidth: contentWidth * 0.68 },
            1: {
              halign: "right",
              cellWidth: contentWidth * 0.32,
              font: "courier",
              fontStyle: "bold",
            },
          },
        });
      }

      const activityNeed = activity.length > 0 ? 14 + activity.length * 7 : 0;
      const cashflowNeed = (input.cashflowTrend?.length ?? 0) >= 2 ? 32 : 0;
      const remaining = REPORT_PDF_CONTENT_BOTTOM - y;
      const drawCashflow =
        cashflowNeed > 0 &&
        (activityNeed === 0 || remaining >= cashflowNeed + activityNeed + 8);
      if (drawCashflow) {
        y = drawCashflowTrend(doc, input, labels, y);
      }

      if (hasSnapshotYtdSignal(input.cashflowYtd)) {
        y = await ensureSnapshotPdfRoom(doc, y, headerInput, 30);
        const ytd = input.cashflowYtd;
        y = reportPdfDrawSectionTitle(doc, labels.ytd, REPORT_PDF_MARGIN, y);
        reportPdfHairline(
          doc,
          REPORT_PDF_MARGIN,
          y,
          REPORT_PDF_MARGIN + contentWidth,
        );
        y += 4;
        y = reportPdfDrawKpiStrip(doc, y, [
          {
            label: labels.income,
            value: formatSnapshotEur(
              ytd.incomeActual,
              locale,
              false,
              input.baseCurrency,
            ),
          },
          {
            label: labels.spent,
            value: formatSnapshotEur(
              ytd.expenseActual,
              locale,
              false,
              input.baseCurrency,
            ),
          },
          {
            label: labels.net,
            value: reportPdfFormatSignedEur(
              ytd.netActual,
              locale,
              false,
              input.baseCurrency,
            ),
            signed: ytd.netActual,
          },
        ]);
      }
    }

    if (activity.length > 0) {
      y = await ensureSnapshotPdfRoom(
        doc,
        y,
        headerInput,
        14 + activity.length * 7,
      );
      y = reportPdfDrawSectionTitle(
        doc,
        labels.sectionActivity,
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
      const activityBody = activity.map((row) => [
        formatSnapshotDate(row.date, locale) ?? row.date,
        pdfSafeText(row.title),
        reportPdfFormatSignedEur(row.amount, locale, false, input.baseCurrency),
      ]);
      y = await reportPdfAutoTable(doc, {
        startY: y,
        pageBreak: "avoid",
        head: [[labels.colDate, labels.colActivity, labels.colAmount]],
        body: activityBody,
        columnStyles: {
          0: { cellWidth: contentWidth * 0.22 },
          1: { cellWidth: contentWidth * 0.5 },
          2: {
            halign: "right",
            cellWidth: contentWidth * 0.28,
            font: "courier",
            fontStyle: "bold",
          },
        },
      });
    }

    const footnotes =
      input.illiquidFootnotes?.filter((line) => line.trim()) ?? [];
    if (footnotes.length > 0) {
      y = await ensureSnapshotPdfRoom(doc, y, headerInput, 16);
      reportPdfSetSansFont(doc, "normal");
      doc.setFontSize(7);
      reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
      for (const line of footnotes.slice(0, 8)) {
        const wrapped = doc.splitTextToSize(
          pdfSafeText(line),
          contentWidth,
        ) as string[];
        doc.text(wrapped.slice(0, 2), REPORT_PDF_MARGIN, y);
        y += Math.min(wrapped.length, 2) * 3.2;
      }
    }
  }

  reportPdfDrawFooters(doc, chromeLabels);
  return reportPdfBlobFromDoc(doc, filename);
}

/** Download the household snapshot PDF (Bridge primary action). */
export async function exportHouseholdSnapshotPdf(
  input: HouseholdSnapshotExportInput,
  labels: HouseholdSnapshotPdfLabels,
): Promise<ReportPdfResult> {
  const result = await buildHouseholdSnapshotPdf(input, labels);
  const exported = exportReportPdfBuild(result);
  if (exported.ok) reportPdfAttachDebugMeta(exported.meta);
  return exported;
}

export type HouseholdSnapshotShareResult =
  | {
      ok: true;
      delivery: "shared";
      meta: import("@/lib/captain/reports/pdf/report-pdf-result-shared").ReportPdfMeta;
    }
  | { ok: false; aborted: true }
  | { ok: false; code: "share_unsupported" | "share_failed"; cause?: unknown }
  | ReportPdfResult;

/**
 * Native share sheet only — does not fall back to download.
 * Callers should hide the control when {@link canShareHouseholdSnapshotPdf} is false.
 */
export async function shareHouseholdSnapshotPdf(
  input: HouseholdSnapshotExportInput,
  labels: HouseholdSnapshotPdfLabels,
  options?: { title?: string; text?: string },
): Promise<HouseholdSnapshotShareResult> {
  const result = await buildHouseholdSnapshotPdf(input, labels);
  if (!result.ok) return result;

  const file = new File([result.build.blob], result.build.filename, {
    type: "application/pdf",
  });

  if (!canSharePdfFile(file) || typeof navigator.share !== "function") {
    return { ok: false, code: "share_unsupported" };
  }

  try {
    await navigator.share({
      files: [file],
      title: options?.title ?? labels.documentTitle,
      text: options?.text ?? labels.brandSubtitle,
    });
    reportPdfAttachDebugMeta(result.meta);
    return { ok: true, delivery: "shared", meta: result.meta };
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") {
      return { ok: false, aborted: true };
    }
    return { ok: false, code: "share_failed", cause };
  }
}

/** Whether the current browser can open a native share sheet for PDFs. */
export function canShareHouseholdSnapshotPdf(): boolean {
  if (typeof navigator === "undefined") return false;
  if (typeof navigator.share !== "function") return false;
  try {
    const probe = new File(
      [new Uint8Array([0x25, 0x50, 0x44, 0x46])],
      "p.pdf",
      {
        type: "application/pdf",
      },
    );
    return canSharePdfFile(probe);
  } catch {
    return false;
  }
}
