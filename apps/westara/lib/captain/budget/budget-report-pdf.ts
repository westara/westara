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
import {
  allocationBarHeight,
  drawAllocationBar,
  drawGroupedColumns,
  drawLegend,
  drawRankBars,
  PDF_BAR_ROW,
} from "@/lib/captain/reports/pdf/design/pdf-charts";
import {
  composeReportPdf,
  drawChartBlock,
  drawHeading,
  drawHero,
  drawHighlights,
  drawKpiStrip,
  drawTable,
  drawTruncationNote,
  drawVerdict,
  type PdfTableCell,
  pdfToneOf,
  type ReportPdfFrame,
} from "@/lib/captain/reports/pdf/design/pdf-components";
import { loadReportPdfCopy } from "@/lib/captain/reports/pdf/design/pdf-copy";
import {
  budgetPlanInsights,
  createPdfFormat,
  pdfSavingsRatePct,
  pdfShareOf,
  pdfSharesTo100,
} from "@/lib/captain/reports/pdf/design/pdf-insights";
import { pdfSeriesFill } from "@/lib/captain/reports/pdf/design/pdf-tokens";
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
  type ReportPdfBuild,
  type ReportPdfChromeLabels,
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
  const generatedAt = input.generatedAt ?? new Date();
  const { locale, labels, year } = input;
  const fmt = createPdfFormat(locale, input.baseCurrency);
  const copy = await loadReportPdfCopy(locale);
  const summary = summarizeBudgetYearForPdf(input.rows, year, ctx);
  const monthly = buildBudgetPdfMonthlyPoints(input.rows, year, ctx);
  const topExpenses = topExpenseCategoriesForPdf(
    input.rows,
    year,
    undefined,
    ctx,
  );
  const name = (category: string) =>
    reportPdfSafeText(input.categoryLabels[category] ?? category);
  const { incomePlanned, expensePlanned, netPlanned } = summary;
  const savingsRate = pdfSavingsRatePct(incomePlanned, expensePlanned);
  const signedCell = (value: number): PdfTableCell => ({
    text: fmt.signed(value, true),
    tone: pdfToneOf(value),
  });

  const frame: ReportPdfFrame = {
    title: labels.title,
    periodLabel: String(year),
    context: [input.captainName],
    documentRef: `budget-plan-${year}`,
    generatedAt,
    locale,
    labels,
  };
  const filename = budgetReportPdfFilename(year, generatedAt);
  return composeReportPdf(frame, filename, async (layout) => {
    const [top] = topExpenses;
    const insights = budgetPlanInsights(copy.budgetPlan, fmt, {
      year,
      income: incomePlanned,
      expense: expensePlanned,
      fixed: summary.fixedExpense,
      top: top
        ? { category: name(top.category), amount: top.annualPlanned }
        : null,
      months: monthly,
    });
    drawVerdict(layout, insights.verdict);
    drawHero(layout, {
      label: labels.heroLabel,
      value: fmt.signed(netPlanned, true),
      delta:
        savingsRate == null
          ? null
          : {
              text: fmt.share(savingsRate),
              tone: pdfToneOf(savingsRate),
              basis: copy.common.ofIncome,
            },
    });
    drawKpiStrip(layout, [
      { label: labels.income, value: fmt.money(incomePlanned, true) },
      { label: labels.expenses, value: fmt.money(expensePlanned, true) },
      { label: labels.planLines, value: String(summary.lineCount) },
      { label: labels.monthsPlanned, value: String(summary.monthsWithPlan) },
    ]);
    drawHighlights(layout, copy.common.highlights, insights.takeaways);

    const incomeFill = pdfSeriesFill(3);
    const expenseFill = pdfSeriesFill(0);
    const legendH = 6;
    drawChartBlock(layout, copy.budgetPlan.chartTitle, 52 + legendH, (area) => {
      drawGroupedColumns(
        layout.doc,
        { ...area, h: area.h - legendH },
        {
          categories: monthly.map((point) => fmt.month(point.month)),
          series: [
            {
              label: labels.income,
              fill: incomeFill,
              values: monthly.map((point) => point.income),
            },
            {
              label: labels.expenses,
              fill: expenseFill,
              values: monthly.map((point) => point.expense),
            },
          ],
          axisFormat: fmt.axis,
        },
      );
      drawLegend(layout.doc, area.x, area.y + area.h - 1.5, [
        { label: labels.income, fill: incomeFill },
        { label: labels.expenses, fill: expenseFill },
      ]);
    });

    const parts = [
      { label: labels.fixedBills, value: summary.fixedExpense },
      { label: labels.flexibleSpending, value: summary.variableExpense },
      { label: labels.oneOff, value: summary.oneTimeExpense },
    ].filter((part) => part.value > 0);
    if (parts.length > 0) {
      const shares = pdfSharesTo100(parts.map((part) => part.value));
      const segments = parts.map((part, index) => ({
        ...part,
        valueLabel: fmt.money(part.value),
        shareLabel: fmt.share(shares[index]),
        fill: pdfSeriesFill(index),
      }));
      drawChartBlock(
        layout,
        labels.compositionTitle,
        allocationBarHeight(segments.length),
        (area) => drawAllocationBar(layout.doc, area, segments),
      );
    }
    if (topExpenses.length > 0) {
      drawChartBlock(
        layout,
        labels.topExpensesTitle,
        topExpenses.length * PDF_BAR_ROW,
        (area) =>
          drawRankBars(
            layout.doc,
            area,
            topExpenses.map((line) => ({
              label: name(line.category),
              value: line.annualPlanned,
              valueLabel: fmt.money(line.annualPlanned, true),
              shareLabel: fmt.share(
                pdfShareOf(line.annualPlanned, expensePlanned),
              ),
            })),
            expenseFill,
          ),
      );
    }
    if (summary.hasActuals) {
      drawHeading(layout, labels.actualsTitle, 20);
      drawKpiStrip(layout, [
        {
          label: labels.incomeActual,
          value: fmt.money(summary.incomeActual, true),
        },
        {
          label: labels.expenseActual,
          value: fmt.money(summary.expenseActual, true),
        },
        {
          label: labels.netActual,
          value: fmt.signed(summary.netActual, true),
          tone: pdfToneOf(summary.netActual),
        },
      ]);
    }

    await drawTable(layout, {
      title: labels.monthlyTitle,
      columns: [
        { title: labels.colMonth, kind: "text" },
        { title: labels.colIncome, kind: "number" },
        { title: labels.colExpenses, kind: "number" },
        { title: labels.colNet, kind: "number" },
      ],
      rows: monthly.map((point) => [
        fmt.month(point.month, "long"),
        fmt.money(point.income, true),
        fmt.money(point.expense, true),
        signedCell(point.net),
      ]),
      totals: [
        copy.common.total,
        fmt.money(incomePlanned, true),
        fmt.money(expensePlanned, true),
        signedCell(netPlanned),
      ],
    });

    // One list per direction, so each can end in its own total.
    const flows = [
      { flow: "income", title: labels.flowIncome, total: incomePlanned },
      { flow: "expense", title: labels.flowExpense, total: expensePlanned },
    ] as const;
    for (const { flow, title, total } of flows) {
      const lines = ranked.lines.filter((line) => line.flow === flow);
      const rest =
        total - lines.reduce((sum, line) => sum + line.annualPlanned, 0);
      const rows: PdfTableCell[][] = lines.map((line) => [
        name(line.category),
        kindLabel(line.entryKind, labels),
        fmt.money(line.annualPlanned, true),
        fmt.share(pdfShareOf(line.annualPlanned, total)),
      ]);
      if (ranked.truncated && rest >= 0.005) {
        rows.push([
          copy.common.other,
          "",
          fmt.money(rest, true),
          fmt.share(pdfShareOf(rest, total)),
        ]);
      }
      await drawTable(layout, {
        title: `${labels.detailTitle} · ${title}`,
        columns: [
          { title: labels.colCategory, kind: "text" },
          { title: labels.colKind, kind: "text" },
          { title: labels.colAnnual, kind: "number" },
          { title: copy.common.share, kind: "number" },
        ],
        rows,
        totals: [copy.common.total, "", fmt.money(total, true), ""],
      });
    }
    drawTruncationNote(
      layout,
      {
        rows: ranked.lines,
        truncated: ranked.truncated,
        total: ranked.total,
      },
      labels,
    );
  });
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
