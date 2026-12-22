/** Client-safe budget year-plan PDF report. */

import { canSharePdfFile } from "@/lib/captain/bridge/household-snapshot-export-shared";
import {
  budgetReportPdfFilename,
  buildBudgetPdfMonthlyPoints,
  buildBudgetPdfYearContext,
  rankBudgetLinesForPdf,
  summarizeBudgetYearForPdf,
  topExpenseCategoriesForPdf,
} from "@/lib/captain/budget/budget-report-pdf-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { monthLabel } from "@/lib/captain/budget/budget-shared";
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
  BudgetPdfLine,
  BudgetPdfMonthPoint,
  BudgetReportPdfSummary,
} from "@/lib/captain/budget/budget-report-pdf-shared";

export {
  budgetReportPdfFilename,
  buildBudgetPdfMonthlyPoints,
  buildBudgetPdfYearContext,
  hasBudgetPlanPdfSignal,
  rankBudgetLinesForPdf,
  summarizeBudgetYearForPdf,
  topExpenseCategoriesForPdf,
} from "@/lib/captain/budget/budget-report-pdf-shared";

export type BudgetReportPdfLabels = ReportPdfChromeLabels & {
  title: string;
  heroLabel: string;
  income: string;
  expenses: string;
  planLines: string;
  monthsPlanned: string;
  compositionTitle: string;
  fixedBills: string;
  flexibleSpending: string;
  oneOff: string;
  topExpensesTitle: string;
  monthlyTitle: string;
  detailTitle: string;
  actualsTitle: string;
  incomeActual: string;
  expenseActual: string;
  netActual: string;
  colMonth: string;
  colIncome: string;
  colExpenses: string;
  colNet: string;
  colCategory: string;
  colKind: string;
  colFlow: string;
  colAnnual: string;
  flowIncome: string;
  flowExpense: string;
  kindFixed: string;
  kindVariable: string;
  kindOneTime: string;
};

export type BudgetReportPdfInput = {
  rows: BudgetEntryRow[];
  year: number;
  /** Pre-localized category display names (slug/value → label). */
  categoryLabels: Record<string, string>;
  captainName?: string | null;
  generatedAt?: Date;
  locale: CaptainLocale;
  baseCurrency?: string;
  labels: BudgetReportPdfLabels;
};

const BUDGET_LABEL_KEYS = [
  "title",
  "heroLabel",
  "income",
  "expenses",
  "planLines",
  "monthsPlanned",
  "compositionTitle",
  "fixedBills",
  "flexibleSpending",
  "oneOff",
  "topExpensesTitle",
  "monthlyTitle",
  "detailTitle",
  "actualsTitle",
  "incomeActual",
  "expenseActual",
  "netActual",
  "colMonth",
  "colIncome",
  "colExpenses",
  "colNet",
  "colCategory",
  "colKind",
  "colFlow",
  "colAnnual",
  "flowIncome",
  "flowExpense",
  "kindFixed",
  "kindVariable",
  "kindOneTime",
] as const;

function kindLabel(
  kind: BudgetEntryRow["entryKind"],
  labels: BudgetReportPdfLabels,
): string {
  if (kind === "fixed") return labels.kindFixed;
  if (kind === "variable") return labels.kindVariable;
  return labels.kindOneTime;
}

function flowLabel(
  flow: BudgetEntryRow["flow"],
  labels: BudgetReportPdfLabels,
): string {
  return flow === "income" ? labels.flowIncome : labels.flowExpense;
}

const CATEGORY_LABEL_MAX = 28;

/** Helvetica-safe label for rank bars / detail table (ASCII ellipsis). */
export function truncateBudgetPdfCategoryLabel(
  raw: string,
  max = CATEGORY_LABEL_MAX,
): string {
  const text = reportPdfSafeText(raw);
  if (text.length <= max) return text;
  const ellipsis = "...";
  if (max <= ellipsis.length) return ellipsis.slice(0, max);
  return `${text.slice(0, max - ellipsis.length)}${ellipsis}`;
}

function categoryDisplay(
  category: string,
  categoryLabels: Record<string, string>,
  max = CATEGORY_LABEL_MAX,
): string {
  return truncateBudgetPdfCategoryLabel(
    categoryLabels[category] ?? category,
    max,
  );
}

export async function buildBudgetReportPdf(
  input: BudgetReportPdfInput,
): Promise<ReportPdfResult> {
  const kind = "budget" as const;
  const ctx = buildBudgetPdfYearContext(input.rows, input.year);
  const ranked = rankBudgetLinesForPdf(input.rows, input.year, undefined, ctx);
  const validation = firstValidationFailure(
    validateReportPdfLocale(input.locale, kind),
    validateReportPdfChromeLabels(input.labels, kind),
    validateRequiredLabelKeys(
      input.labels as unknown as Record<string, unknown>,
      [...BUDGET_LABEL_KEYS],
      kind,
    ),
    validateNonEmptyRows(ranked.total, kind, "No budget plan lines"),
  );
  if (validation) return validation;

  return runReportPdfBuild(
    {
      kind,
      locale: input.locale,
      rowCount: ranked.total,
      truncated: ranked.truncated,
    },
    async () => renderBudgetReportPdf(input, ranked, ctx),
  );
}

async function renderBudgetReportPdf(
  input: BudgetReportPdfInput,
  ranked: ReturnType<typeof rankBudgetLinesForPdf>,
  ctx: ReturnType<typeof buildBudgetPdfYearContext>,
): Promise<ReportPdfBuild> {
  const { jsPDF } = await import("jspdf");
  const generatedAt = input.generatedAt ?? new Date();
  const locale = input.locale;
  const ccy = input.baseCurrency ?? "EUR";
  const labels = input.labels;
  const year = input.year;
  const summary = summarizeBudgetYearForPdf(input.rows, year, ctx);
  const monthly = buildBudgetPdfMonthlyPoints(input.rows, year, ctx);
  const topExpenses = topExpenseCategoriesForPdf(
    input.rows,
    year,
    undefined,
    ctx,
  );
  const formatLocale = reportPdfLocaleString(locale);

  const money = (value: number | null | undefined, precise = false) =>
    reportPdfFormatEur(value, locale, precise, ccy);
  const signedMoney = (value: number | null | undefined, precise = false) =>
    reportPdfFormatSignedEur(value, locale, precise, ccy);
  /** Outflows match page KPIs — negative signed euros (storage stays positive). */
  const expenseMoney = (value: number | null | undefined, precise = false) => {
    if (value == null || !Number.isFinite(value)) return "—";
    if (value === 0) return money(0, precise);
    return signedMoney(-Math.abs(value), precise);
  };

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const contentWidth = reportPdfContentWidth(doc);
  const filename = budgetReportPdfFilename(year, generatedAt);
  const documentRef = `budget-plan-${year}`;

  let y = await reportPdfDrawHeader(doc, {
    title: labels.title,
    periodLabel: String(year),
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
    signedMoney(summary.netPlanned, true),
    // Magnitudes with a single minus (avoid double-negative with signed expense).
    `${money(summary.incomePlanned, true)} - ${money(summary.expensePlanned, true)}`,
    summary.netPlanned,
  );

  const kpis: ReportPdfKpiItem[] = [
    {
      label: labels.income,
      value: money(summary.incomePlanned, true),
    },
    {
      label: labels.expenses,
      value: expenseMoney(summary.expensePlanned, true),
      signed: summary.expensePlanned > 0 ? -summary.expensePlanned : 0,
    },
    {
      label: labels.planLines,
      value: String(summary.lineCount),
    },
    {
      label: labels.monthsPlanned,
      value: String(summary.monthsWithPlan),
    },
  ];
  y = reportPdfDrawKpiStrip(doc, y, kpis);

  if (summary.hasActuals) {
    y = reportPdfDrawSectionTitle(
      doc,
      labels.actualsTitle,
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
        label: labels.incomeActual,
        value: money(summary.incomeActual, true),
      },
      {
        label: labels.expenseActual,
        value: expenseMoney(summary.expenseActual, true),
        signed: summary.expenseActual > 0 ? -summary.expenseActual : 0,
      },
      {
        label: labels.netActual,
        value: signedMoney(summary.netActual, true),
        signed: summary.netActual,
      },
    ]);
  }

  const composition = [
    {
      label: labels.fixedBills,
      value: summary.fixedExpense,
    },
    {
      label: labels.flexibleSpending,
      value: summary.variableExpense,
    },
    {
      label: labels.oneOff,
      value: summary.oneTimeExpense,
    },
  ].filter((part) => part.value > 0);

  if (composition.length > 0) {
    y = reportPdfDrawSectionTitle(
      doc,
      labels.compositionTitle,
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
      composition.map((part) => ({
        label: part.label,
        valueLabel: expenseMoney(part.value, true),
        weight: part.value,
      })),
    );
  }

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
      topExpenses.map((line) => ({
        label: categoryDisplay(line.category, input.categoryLabels),
        valueLabel: expenseMoney(line.annualPlanned, true),
        weight: line.annualPlanned,
      })),
    );
  }

  y = reportPdfDrawSectionTitle(doc, labels.monthlyTitle, REPORT_PDF_MARGIN, y);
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
      [labels.colMonth, labels.colIncome, labels.colExpenses, labels.colNet],
    ],
    body: monthly.map((point) => [
      reportPdfSafeText(monthLabel(point.month, formatLocale)),
      money(point.income, true),
      expenseMoney(point.expense, true),
      signedMoney(point.net, true),
    ]),
    columnStyles: {
      0: { halign: "left" },
      1: { halign: "right" },
      2: { halign: "right" },
      3: { halign: "right" },
    },
  });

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
      [labels.colCategory, labels.colFlow, labels.colKind, labels.colAnnual],
    ],
    body: ranked.lines.map((line) => [
      categoryDisplay(line.category, input.categoryLabels),
      flowLabel(line.flow, labels),
      kindLabel(line.entryKind, labels),
      line.flow === "expense"
        ? expenseMoney(line.annualPlanned, true)
        : money(line.annualPlanned, true),
    ]),
    columnStyles: {
      0: { halign: "left" },
      1: { halign: "left" },
      2: { halign: "left" },
      3: { halign: "right" },
    },
  });

  if (ranked.truncated) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
    doc.text(
      `${reportPdfFormatShowingOf(ranked.lines.length, ranked.total, labels.showingOf)} · ${labels.truncatedCsvHint}`,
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

export async function exportBudgetReportPdf(
  input: BudgetReportPdfInput,
): Promise<ReportPdfResult> {
  const result = await buildBudgetReportPdf(input);
  const exported = exportReportPdfBuild(result);
  if (exported.ok) reportPdfAttachDebugMeta(exported.meta);
  return exported;
}

export type BudgetReportShareResult =
  | { ok: true; delivery: "shared"; meta: ReportPdfMeta }
  | { ok: false; aborted: true }
  | { ok: false; code: "share_unsupported" | "share_failed"; cause?: unknown }
  | ReportPdfResult;

/** Whether the browser can open a native share sheet for PDF files. */
export function canShareBudgetReportPdf(): boolean {
  if (typeof navigator === "undefined") return false;
  if (typeof navigator.share !== "function") return false;
  try {
    const probe = new File(
      [new Uint8Array([0x25, 0x50, 0x44, 0x46])],
      "p.pdf",
      { type: "application/pdf" },
    );
    return canSharePdfFile(probe);
  } catch {
    return false;
  }
}

/**
 * Native share sheet only — no download fallback.
 * Hide the control when {@link canShareBudgetReportPdf} is false.
 */
export async function shareBudgetReportPdf(
  input: BudgetReportPdfInput,
  options?: { title?: string; text?: string },
): Promise<BudgetReportShareResult> {
  const result = await buildBudgetReportPdf(input);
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
