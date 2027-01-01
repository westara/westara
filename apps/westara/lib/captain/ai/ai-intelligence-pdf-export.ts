/** Client-safe PDF export for AI Intelligence. */

import type {
  BudgetIntelligenceResult,
  StockIntelligenceResult,
} from "@/lib/captain/ai/ai-intelligence-shared";
import {
  drawRankBars,
  PDF_BAR_ROW,
} from "@/lib/captain/reports/pdf/design/pdf-charts";
import {
  composeReportPdf,
  drawCallout,
  drawChartBlock,
  drawHeading,
  drawKpiStrip,
  drawParagraph,
  drawVerdict,
  type PdfTone,
  type ReportPdfFrame,
} from "@/lib/captain/reports/pdf/design/pdf-components";
import {
  loadReportPdfCopy,
  type ReportPdfCopy,
} from "@/lib/captain/reports/pdf/design/pdf-copy";
import { createPdfFormat } from "@/lib/captain/reports/pdf/design/pdf-insights";
import type { ReportPdfLayout } from "@/lib/captain/reports/pdf/design/pdf-layout";
import { pdfSeriesFill } from "@/lib/captain/reports/pdf/design/pdf-tokens";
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

type AiCopy = ReportPdfCopy["intelligence"];

function intelligenceChromeLabels(copy: AiCopy): ReportPdfChromeLabels {
  return {
    brand: copy.brand,
    confidential: copy.confidential,
    personalData: copy.personalData,
    generatedTemplate: copy.generated,
    footer: copy.footer,
    footerSecondary: copy.footerSecondary,
    pageOf: copy.pageOf,
    showingOf: copy.showingOf,
    truncatedCsvHint: copy.truncated,
    refTemplate: copy.ref,
  };
}

/** Model text as plain sentences: no headings, bold marks, bullets or links. */
export function plainTextFromMarkdown(markdown: string): string[] {
  return markdown
    .split("\n")
    .map((line) =>
      reportPdfSafeText(
        line
          .replace(/^\s*(#{1,6}|>|[-*+]|\d+[.)])\s+/, "")
          .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
          .replace(/(\*\*|__|`+|~~)/g, "")
          .replace(/(^|\s)[*_]([^*_]+)[*_](?=\W|$)/g, "$1$2"),
      ).trim(),
    )
    .filter((line) => line && !/^([-*_|:\s]+)$/.test(line));
}

export async function buildIntelligencePdf(
  input: IntelligencePdfInput,
): Promise<ReportPdfResult> {
  const kind = "intelligence" as const;
  const locale = input.locale ?? "en";
  const localeFail = validateReportPdfLocale(locale, kind);
  if (localeFail) return localeFail;
  const copy = await loadReportPdfCopy(locale);
  const labels = intelligenceChromeLabels(copy.intelligence);
  const validation = firstValidationFailure(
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

  return runReportPdfBuild(
    {
      kind,
      locale,
      rowCount: input.kind === "budget" ? 1 : (input.stocks?.length ?? 0),
    },
    async () => renderIntelligencePdf(input, locale, copy.intelligence, labels),
  );
}

function drawBullets(
  layout: ReportPdfLayout,
  title: string,
  lines: readonly string[],
): void {
  const rows = lines.flatMap((line) => plainTextFromMarkdown(line));
  if (rows.length === 0) return;
  drawHeading(layout, title, 8);
  for (const row of rows) drawParagraph(layout, row, { bullet: true });
  layout.y += 3;
}

function verdictLabel(
  verdict: StockIntelligenceResult["verdict"],
  copy: AiCopy,
): string {
  if (verdict === "strong_buy") return copy.strongBuy;
  if (verdict === "strong_sell") return copy.strongSell;
  return copy[verdict];
}

function verdictTone(verdict: StockIntelligenceResult["verdict"]): PdfTone {
  if (verdict === "hold") return "none";
  return verdict === "buy" || verdict === "strong_buy" ? "gain" : "loss";
}

async function renderIntelligencePdf(
  input: IntelligencePdfInput,
  locale: CaptainLocale,
  copy: AiCopy,
  labels: ReportPdfChromeLabels,
): Promise<ReportPdfBuild> {
  const fmt = createPdfFormat(locale);
  const generatedAt = input.generatedAt ?? new Date();
  const stamp = generatedAt.toISOString().slice(0, 10);
  const stocks = input.kind === "stock" ? (input.stocks ?? []) : [];
  const budget = input.kind === "budget" ? input.budget : null;
  const frame: ReportPdfFrame = {
    title: budget ? copy.titleBudget : copy.titleStock,
    periodLabel: fmt.day(stamp),
    context: [input.captainName],
    documentRef: `intelligence-${input.kind}-${stamp}`,
    generatedAt,
    locale,
    labels,
  };

  const filename = `captain-intelligence-${input.kind}-${stamp}.pdf`;
  return composeReportPdf(frame, filename, async (layout) => {
    if (budget) {
      drawVerdict(layout, plainTextFromMarkdown(budget.headline).join(" "));
      for (const line of plainTextFromMarkdown(budget.summaryMarkdown)) {
        drawParagraph(layout, line);
      }
      layout.y += 3;
      const bars = budget.categoryChart
        .filter((point) => Number.isFinite(point.value) && point.value > 0)
        .sort((a, b) => b.value - a.value)
        .slice(0, 8);
      if (bars.length > 0) {
        drawChartBlock(
          layout,
          copy.byCategory,
          bars.length * PDF_BAR_ROW,
          (area) =>
            drawRankBars(
              layout.doc,
              area,
              bars.map((point) => ({
                label: reportPdfSafeText(point.label),
                value: point.value,
                valueLabel: fmt.money(point.value),
              })),
              pdfSeriesFill(0),
            ),
        );
      }
      drawBullets(
        layout,
        copy.insights,
        budget.insights.map((item) => `${item.title}: ${item.detail}`),
      );
      drawBullets(layout, copy.recommendations, budget.recommendations);
    }

    for (const stock of stocks) {
      // Name, verdict and key figures stay together.
      layout.ensureRoom(52);
      drawHeading(layout, reportPdfSafeText(stock.symbol), 40);
      for (const line of plainTextFromMarkdown(stock.headline)) {
        drawParagraph(layout, line, { bold: true });
      }
      layout.y += 1;
      drawKpiStrip(layout, [
        {
          label: copy.verdictLabel,
          value: verdictLabel(stock.verdict, copy),
          tone: verdictTone(stock.verdict),
        },
        { label: copy.confidence, value: fmt.share(stock.confidencePct, 0) },
        {
          label: copy.riskReward,
          value: reportPdfSafeText(stock.riskRewardRatio),
        },
        {
          label: `${copy.size} (${copy.ofEquities})`,
          value: fmt.share(stock.suggestedPositionPct),
        },
      ]);
      drawBullets(layout, copy.reasons, stock.keyReasons);
      drawBullets(layout, copy.risks, stock.risks);
    }
    drawCallout(layout, copy.disclaimerTitle, [copy.disclaimer]);
  });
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
