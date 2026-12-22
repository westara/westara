/** Client-safe budget Actuals (plan vs Ist) PDF report. */

import { canSharePdfFile } from "@/lib/captain/bridge/household-snapshot-export-shared";
import {
  type BudgetActualsPdfPeriod,
  budgetActualsReportPdfFilename,
  rankBudgetActualsCategoriesForPdf,
  summarizeBudgetActualsForPdf,
  topBudgetActualsExpensesForPdf,
} from "@/lib/captain/budget/budget-actuals-report-pdf-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { monthLabel } from "@/lib/captain/budget/budget-shared";
import type { SavingsActualParts } from "@/lib/captain/budget/savings-shared";
import {
  reportPdfAutoTable,
  reportPdfBlobFromDoc,
  reportPdfContentWidth,
  reportPdfDrawFooters,
  reportPdfDrawHeader,
  reportPdfDrawHero,
  reportPdfDrawKpiStrip,
  reportPdfDrawRankBars,
  reportPdfDrawSectionTitle,
  reportPdfHairline,
  reportPdfSetRgb,
} from "@/lib/captain/reports/pdf/report-pdf-chrome";
import {
  exportReportPdfBuild,
  reportPdfAttachDebugMeta,
  runReportPdfBuild,
} from "@/lib/captain/reports/pdf/report-pdf-pipeline";
import type {
  ReportPdfMeta,
  ReportPdfResult,
} from "@/lib/captain/reports/pdf/report-pdf-result-shared";
import {
  REPORT_PDF_MARGIN,
  REPORT_PDF_MUTED,
  type ReportPdfBuild,
  type ReportPdfChromeLabels,
  type ReportPdfKpiItem,
  reportPdfFormatEur,
  reportPdfFormatPct,
  reportPdfFormatShowingOf,
  reportPdfFormatSignedEur,
  reportPdfLocaleString,
  reportPdfSafeText,
} from "@/lib/captain/reports/pdf/report-pdf-shared";
import {
  firstValidationFailure,
  validateNonEmptyRows,
  validateReportPdfChromeLabels,
  validateReportPdfLocale,
  validateRequiredLabelKeys,
} from "@/lib/captain/reports/pdf/report-pdf-validate-shared";
import type { CaptainLocale } from "@/lib/i18n/config";

export type {
  BudgetActualsPdfPeriod,
  BudgetActualsReportPdfSummary,
} from "@/lib/captain/budget/budget-actuals-report-pdf-shared";

export {
  budgetActualsReportPdfFilename,
  hasBudgetActualsPdfSignal,
  rankBudgetActualsCategoriesForPdf,
  summarizeBudgetActualsForPdf,
  topBudgetActualsExpensesForPdf,
} from "@/lib/captain/budget/budget-actuals-report-pdf-shared";

export type BudgetActualsReportPdfLabels = ReportPdfChromeLabels & {
  title: string;
  heroLabel: string;
  income: string;
  expenses: string;
  planUsed: string;
  categories: string;
  topExpensesTitle: string;
  detailTitle: string;
  planVsActualTitle: string;
  incomePlanned: string;
  expensePlanned: string;
  netPlanned: string;
  colCategory: string;
  colFlow: string;
  colPlanned: string;
  colActual: string;
  colVariance: string;
  colShare: string;
  flowIncome: string;
  flowExpense: string;
};

export type BudgetActualsReportPdfInput = {
  rows: BudgetEntryRow[];
  period: BudgetActualsPdfPeriod;
  categoryLabels: Record<string, string>;
  captainName?: string | null;
  generatedAt?: Date;
  locale: CaptainLocale;
  baseCurrency?: string;
  labels: BudgetActualsReportPdfLabels;
  /** Display-only Sparen line. Expense totals stay on stored categories. */
  savingsParts?: SavingsActualParts | null;
};

const ACTUALS_LABEL_KEYS = [
  "title",
  "heroLabel",
  "income",
  "expenses",
  "planUsed",
  "categories",
  "topExpensesTitle",
  "detailTitle",
  "planVsActualTitle",
  "incomePlanned",
  "expensePlanned",
  "netPlanned",
  "colCategory",
  "colFlow",
  "colPlanned",
  "colActual",
  "colVariance",
  "colShare",
  "flowIncome",
  "flowExpense",
] as const;

function categoryDisplay(
  category: string,
  categoryLabels: Record<string, string>,
  max = 26,
): string {
  const text = reportPdfSafeText(categoryLabels[category] ?? category);
  if (text.length <= max) return text;
  const ellipsis = "...";
  if (max <= ellipsis.length) return ellipsis.slice(0, max);
  return `${text.slice(0, max - ellipsis.length)}${ellipsis}`;
}

function periodLabel(
  period: BudgetActualsPdfPeriod,
  locale: CaptainLocale,
): string {
  const formatLocale = reportPdfLocaleString(locale);
  if (period.month == null) return String(period.year);
  return `${monthLabel(period.month, formatLocale)} ${period.year}`;
}

export async function buildBudgetActualsReportPdf(
  input: BudgetActualsReportPdfInput,
): Promise<ReportPdfResult> {
  const kind = "budget_actuals" as const;
  const ranked = rankBudgetActualsCategoriesForPdf(
    input.rows,
    input.period,
    undefined,
    input.savingsParts,
  );
  const validation = firstValidationFailure(
    validateReportPdfLocale(input.locale, kind),
    validateReportPdfChromeLabels(input.labels, kind),
    validateRequiredLabelKeys(
      input.labels as unknown as Record<string, unknown>,
      [...ACTUALS_LABEL_KEYS],
      kind,
    ),
    validateNonEmptyRows(ranked.total, kind, "No actuals for period"),
  );
  if (validation) return validation;

  return runReportPdfBuild(
    {
      kind,
      locale: input.locale,
      rowCount: ranked.total,
      truncated: ranked.truncated,
    },
    async () => renderBudgetActualsReportPdf(input, ranked),
  );
}

async function renderBudgetActualsReportPdf(
  input: BudgetActualsReportPdfInput,
  ranked: ReturnType<typeof rankBudgetActualsCategoriesForPdf>,
): Promise<ReportPdfBuild> {
  const { jsPDF } = await import("jspdf");
  const generatedAt = input.generatedAt ?? new Date();
  const locale = input.locale;
  const ccy = input.baseCurrency ?? "EUR";
  const labels = input.labels;
  const summary = summarizeBudgetActualsForPdf(input.rows, input.period);
  const topExpenses = topBudgetActualsExpensesForPdf(
    input.rows,
    input.period,
    undefined,
    input.savingsParts,
  );
  const periodText = periodLabel(input.period, locale);

  const money = (value: number | null | undefined, precise = false) =>
    reportPdfFormatEur(value, locale, precise, ccy);
  const signedMoney = (value: number | null | undefined, precise = false) =>
    reportPdfFormatSignedEur(value, locale, precise, ccy);
  const expenseMoney = (value: number | null | undefined, precise = false) => {
    if (value == null || !Number.isFinite(value)) return "—";
    if (value === 0) return money(0, precise);
    return signedMoney(-Math.abs(value), precise);
  };

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const contentWidth = reportPdfContentWidth(doc);
  const filename = budgetActualsReportPdfFilename(input.period, generatedAt);
  const documentRef =
    input.period.month == null
      ? `budget-actuals-${input.period.year}`
      : `budget-actuals-${input.period.year}-${String(input.period.month).padStart(2, "0")}`;

  let y = await reportPdfDrawHeader(doc, {
    title: labels.title,
    periodLabel: periodText,
    captainName: input.captainName,
    documentRef,
    generatedAt,
    locale,
    labels,
  });

  y = reportPdfDrawHero(
    doc,
    y,
    labels.heroLabel,
    signedMoney(summary.netActual, true),
    `${money(summary.incomeActual, true)} - ${money(summary.expenseActual, true)}`,
    summary.netActual,
  );

  const kpis: ReportPdfKpiItem[] = [
    {
      label: labels.income,
      value: money(summary.incomeActual, true),
    },
    {
      label: labels.expenses,
      value: expenseMoney(summary.expenseActual, true),
      signed: summary.expenseActual > 0 ? -summary.expenseActual : 0,
    },
    {
      label: labels.planUsed,
      value:
        summary.expenseSpentPct != null
          ? reportPdfFormatPct(summary.expenseSpentPct, locale, 0).replace(
              /^\+/,
              "",
            )
          : "—",
    },
    {
      label: labels.categories,
      value: String(summary.categoryCount),
    },
  ];
  y = reportPdfDrawKpiStrip(doc, y, kpis);

  y = reportPdfDrawSectionTitle(
    doc,
    labels.planVsActualTitle,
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
  y = reportPdfDrawKpiStrip(doc, y, [
    {
      label: labels.incomePlanned,
      value: money(summary.incomePlanned, true),
    },
    {
      label: labels.expensePlanned,
      value: expenseMoney(summary.expensePlanned, true),
      signed: summary.expensePlanned > 0 ? -summary.expensePlanned : 0,
    },
    {
      label: labels.netPlanned,
      value: signedMoney(summary.netPlanned, true),
      signed: summary.netPlanned,
    },
  ]);

  if (topExpenses.length > 0) {
    y = reportPdfDrawSectionTitle(
      doc,
      labels.topExpensesTitle,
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
    y = reportPdfDrawRankBars(
      doc,
      y,
      topExpenses.map((row) => ({
        label: categoryDisplay(row.category, input.categoryLabels),
        valueLabel: expenseMoney(row.actual, true),
        weight: row.actual,
      })),
    );
  }

  y = reportPdfDrawSectionTitle(doc, labels.detailTitle, REPORT_PDF_MARGIN, y);
  reportPdfHairline(
    doc,
    REPORT_PDF_MARGIN,
    y,
    REPORT_PDF_MARGIN + contentWidth,
  );
  y += 3;

  y = await reportPdfAutoTable(doc, {
    startY: y,
    head: [
      [
        labels.colCategory,
        labels.colFlow,
        labels.colPlanned,
        labels.colActual,
        labels.colVariance,
        labels.colShare,
      ],
    ],
    body: ranked.rows.map((row) => [
      categoryDisplay(row.category, input.categoryLabels),
      row.flow === "income" ? labels.flowIncome : labels.flowExpense,
      row.flow === "expense"
        ? expenseMoney(row.planned, true)
        : money(row.planned, true),
      row.flow === "expense"
        ? expenseMoney(row.actual, true)
        : money(row.actual, true),
      signedMoney(row.variance, true),
      reportPdfFormatPct(row.sharePct, locale, 0).replace(/^\+/, ""),
    ]),
    columnStyles: {
      0: { halign: "left" },
      1: { halign: "left" },
      2: { halign: "right" },
      3: { halign: "right" },
      4: { halign: "right" },
      5: { halign: "right" },
    },
  });

  if (ranked.truncated) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
    doc.text(
      `${reportPdfFormatShowingOf(ranked.rows.length, ranked.total, labels.showingOf)} · ${labels.truncatedCsvHint}`,
      REPORT_PDF_MARGIN,
      Math.min(y + 2, 270),
      { maxWidth: contentWidth },
    );
  }

  reportPdfDrawFooters(doc, labels);
  const built = reportPdfBlobFromDoc(doc, filename);
  return {
    blob: built.blob,
    filename: built.filename,
    byteLength: built.byteLength,
  };
}

export async function exportBudgetActualsReportPdf(
  input: BudgetActualsReportPdfInput,
): Promise<ReportPdfResult> {
  const result = await buildBudgetActualsReportPdf(input);
  const exported = exportReportPdfBuild(result);
  if (exported.ok) reportPdfAttachDebugMeta(exported.meta);
  return exported;
}

export type BudgetActualsShareResult =
  | { ok: true; delivery: "shared"; meta: ReportPdfMeta }
  | { ok: false; aborted: true }
  | { ok: false; code: "share_unsupported" | "share_failed"; cause?: unknown }
  | ReportPdfResult;

export async function shareBudgetActualsReportPdf(
  input: BudgetActualsReportPdfInput,
  options?: { title?: string; text?: string },
): Promise<BudgetActualsShareResult> {
  const result = await buildBudgetActualsReportPdf(input);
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
      title: options?.title ?? input.labels.title,
      text: options?.text ?? input.labels.brand,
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
