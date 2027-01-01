/** Client-safe budget Actuals (plan vs Ist) PDF report. */

import { canSharePdfFile } from "@/lib/captain/bridge/household-snapshot-export-shared";
import {
  actualsRowKey,
  type BudgetActualsPdfPeriod,
  budgetActualsReportPdfFilename,
  rankBudgetActualsCategoriesForPdf,
  summarizeBudgetActualsForPdf,
} from "@/lib/captain/budget/budget-actuals-report-pdf-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import type { SavingsActualParts } from "@/lib/captain/budget/savings-shared";
import {
  drawPlanActualBars,
  PDF_PLAN_ROW,
} from "@/lib/captain/reports/pdf/design/pdf-charts";
import {
  composeReportPdf,
  drawChartBlock,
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
import {
  fillPdfCopy,
  loadReportPdfCopy,
} from "@/lib/captain/reports/pdf/design/pdf-copy";
import {
  budgetActualsInsights,
  createPdfFormat,
  pdfSavingsRatePct,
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

/** Expense categories in the plan-and-actual chart. */
const ACTUALS_PDF_CHART_ROWS = 8;

async function renderBudgetActualsReportPdf(
  input: BudgetActualsReportPdfInput,
  ranked: ReturnType<typeof rankBudgetActualsCategoriesForPdf>,
): Promise<ReportPdfBuild> {
  const generatedAt = input.generatedAt ?? new Date();
  const { locale, labels, period } = input;
  const fmt = createPdfFormat(locale, input.baseCurrency);
  const copy = await loadReportPdfCopy(locale);
  const summary = summarizeBudgetActualsForPdf(input.rows, period);
  const all = rankBudgetActualsCategoriesForPdf(
    input.rows,
    period,
    Number.POSITIVE_INFINITY,
    input.savingsParts,
  ).rows;
  const periodText =
    period.month == null
      ? String(period.year)
      : `${fmt.month(period.month, "long")} ${period.year}`;
  const name = (category: string) =>
    reportPdfSafeText(input.categoryLabels[category] ?? category);
  const savingsRate = pdfSavingsRatePct(
    summary.incomeActual,
    summary.expenseActual,
  );
  /** Above plan is good for income and bad for spending. */
  const gapTone = (flow: "income" | "expense", gap: number) =>
    pdfToneOf(flow === "income" ? gap : -gap);
  const gapDelta = (
    flow: "income" | "expense",
    planned: number,
    actual: number,
  ) =>
    planned > 0
      ? {
          text: fmt.signed(actual - planned),
          tone: gapTone(flow, actual - planned),
          basis: copy.common.vsPlan,
        }
      : null;

  const month =
    period.month == null ? "" : `-${String(period.month).padStart(2, "0")}`;
  const frame: ReportPdfFrame = {
    title: labels.title,
    periodLabel: periodText,
    context: [input.captainName],
    documentRef: `budget-actuals-${period.year}${month}`,
    generatedAt,
    locale,
    labels,
  };
  const filename = budgetActualsReportPdfFilename(period, generatedAt);
  return composeReportPdf(frame, filename, async (layout) => {
    const expenses = all.filter((row) => row.flow === "expense");
    const insights = budgetActualsInsights(copy.budgetActuals, fmt, {
      period: periodText,
      income: summary.incomeActual,
      expense: summary.expenseActual,
      expensePlanned: summary.expensePlanned,
      categories: expenses.map((row) => ({
        name: name(row.category),
        planned: row.planned,
        variance: row.variance,
      })),
    });
    drawVerdict(layout, insights.verdict);
    const hasPlan = summary.incomePlanned > 0 || summary.expensePlanned > 0;
    const netGap = summary.netActual - summary.netPlanned;
    drawHero(layout, {
      label: labels.heroLabel,
      value: fmt.signed(summary.netActual, true),
      delta: hasPlan
        ? {
            text: fmt.signed(netGap, true),
            tone: pdfToneOf(netGap),
            basis: copy.common.vsPlan,
          }
        : null,
      note: hasPlan
        ? `${labels.netPlanned}: ${fmt.signed(summary.netPlanned, true)}`
        : null,
    });
    drawKpiStrip(layout, [
      {
        label: labels.income,
        value: fmt.money(summary.incomeActual, true),
        delta: gapDelta("income", summary.incomePlanned, summary.incomeActual),
      },
      {
        label: labels.expenses,
        value: fmt.money(summary.expenseActual, true),
        delta: gapDelta(
          "expense",
          summary.expensePlanned,
          summary.expenseActual,
        ),
      },
      { label: labels.planUsed, value: fmt.share(summary.expenseSpentPct, 0) },
      { label: copy.common.savingsRate, value: fmt.share(savingsRate) },
    ]);
    drawHighlights(layout, copy.common.highlights, insights.takeaways);

    const bars = [...expenses]
      .sort(
        (a, b) => Math.max(b.actual, b.planned) - Math.max(a.actual, a.planned),
      )
      .slice(0, ACTUALS_PDF_CHART_ROWS);
    if (bars.length > 0) {
      drawChartBlock(
        layout,
        copy.budgetActuals.chartTitle,
        bars.length * PDF_PLAN_ROW,
        (area) =>
          drawPlanActualBars(
            layout.doc,
            area,
            bars.map((row) => ({
              label: name(row.category),
              planned: row.planned,
              actual: row.actual,
              plannedLabel: fmt.money(row.planned),
              actualLabel: fmt.money(row.actual),
              deltaLabel: fmt.signed(row.variance),
              deltaTone: gapTone("expense", row.variance),
            })),
            pdfSeriesFill(0),
          ),
      );
    }

    // One list per direction, so each can end in its own total.
    const flows = [
      {
        flow: "income",
        title: labels.flowIncome,
        planned: summary.incomePlanned,
        actual: summary.incomeActual,
      },
      {
        flow: "expense",
        title: labels.flowExpense,
        planned: summary.expensePlanned,
        actual: summary.expenseActual,
      },
    ] as const;
    const listed = new Set(ranked.rows.map(actualsRowKey));
    for (const { flow, title, planned, actual } of flows) {
      const own = all.filter((row) => row.flow === flow);
      const shown = own.filter((row) => listed.has(actualsRowKey(row)));
      const others = own.filter((row) => !listed.has(actualsRowKey(row)));
      const sum = (pick: (row: (typeof own)[number]) => number) =>
        others.reduce((total, row) => total + pick(row), 0);
      const lines = shown.map((row) => ({
        label: name(row.category),
        planned: row.planned,
        actual: row.actual,
      }));
      if (others.length > 0) {
        lines.push({
          label: fillPdfCopy(copy.common.otherRows, { count: others.length }),
          planned: sum((row) => row.planned),
          actual: sum((row) => row.actual),
        });
      }
      const shares = pdfSharesTo100(lines.map((line) => line.actual));
      const cells = (
        label: string,
        plan: number,
        spent: number,
        share: string,
      ): PdfTableCell[] => [
        label,
        fmt.money(plan, true),
        fmt.money(spent, true),
        {
          text: fmt.signed(spent - plan, true),
          tone: gapTone(flow, spent - plan),
        },
        share,
      ];
      await drawTable(layout, {
        title: `${labels.detailTitle} · ${title}`,
        columns: [
          { title: labels.colCategory, kind: "text" },
          { title: labels.colPlanned, kind: "number" },
          { title: labels.colActual, kind: "number" },
          { title: labels.colVariance, kind: "number" },
          { title: labels.colShare, kind: "number" },
        ],
        rows: lines.map((line, index) =>
          cells(
            line.label,
            line.planned,
            line.actual,
            fmt.share(shares[index]),
          ),
        ),
        totals: cells(copy.common.total, planned, actual, ""),
      });
    }
    drawTruncationNote(layout, ranked, labels);
  });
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
