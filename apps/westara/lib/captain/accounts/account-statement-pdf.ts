/** Client-safe Konto statement PDF — jsPDF on the shared report chrome. */

import type { AccountStatementDocument } from "@/lib/captain/accounts/account-statement-shared";
import { accountStatementFilename } from "@/lib/captain/accounts/account-statement-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import {
  drawRankBars,
  drawTrendChart,
  PDF_BAR_ROW,
} from "@/lib/captain/reports/pdf/design/pdf-charts";
import {
  composeReportPdf,
  drawCallout,
  drawChartBlock,
  drawHero,
  drawHeroPair,
  drawHighlights,
  drawKpiStrip,
  drawNote,
  drawTable,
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
  createPdfFormat,
  statementInsights,
} from "@/lib/captain/reports/pdf/design/pdf-insights";
import {
  PDF_FILL_GAIN,
  PDF_FILL_LOSS,
} from "@/lib/captain/reports/pdf/design/pdf-tokens";
import { runReportPdfBuild } from "@/lib/captain/reports/pdf/report-pdf-pipeline";
import type { ReportPdfResult } from "@/lib/captain/reports/pdf/report-pdf-result-shared";
import {
  REPORT_PDF_MISSING,
  type ReportPdfBuild,
  type ReportPdfChromeLabels,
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

/** End-of-day balances over the period, placed by date. */
export function statementBalancePoints(
  statement: AccountStatementDocument,
): Array<{ at: number; value: number }> {
  const start = Date.parse(statement.periodStart);
  const span = Date.parse(statement.periodEnd) - start;
  if (!(span > 0)) return [];
  const byDay = new Map<string, number>();
  for (const row of statement.rows) {
    if (row.balance != null) byDay.set(row.date, row.balance);
  }
  const points = [{ at: 0, value: statement.opening }];
  for (const [day, value] of [...byDay].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const at = (Date.parse(day) - start) / span;
    points.push({ at: Math.min(1, Math.max(0, at)), value });
  }
  points.push({ at: 1, value: statement.closing });
  return points;
}

async function renderAccountStatementPdf(
  input: AccountStatementPdfInput,
): Promise<ReportPdfBuild> {
  const { statement, labels, locale } = input;
  const generatedAt = input.generatedAt ?? new Date();
  const fmt = createPdfFormat(locale, statement.currency);
  const copy = await loadReportPdfCopy(locale);
  const ledger = statement.presentation === "ledger";
  const filename = accountStatementFilename(
    statement.accountSlug,
    statement.periodStart,
    statement.periodEnd,
  );
  const frame: ReportPdfFrame = {
    title: labels.title,
    periodLabel: reportPdfSafeText(input.periodLabel).replace(" · ", " – "),
    context: [
      statement.accountName,
      statement.currency,
      statement.institutionName,
      statement.ibanMasked,
      statement.captainName,
    ],
    documentRef: filename.replace(/\.pdf$/i, ""),
    generatedAt,
    locale,
    labels,
  };
  return composeReportPdf(frame, filename, async (layout) => {
    const insights = statementInsights(copy.statement, fmt, {
      ledger,
      closing: statement.closing,
      net: statement.net,
      rows: statement.rows,
    });
    drawVerdict(layout, insights.verdict);
    if (ledger) {
      drawHeroPair(layout, [
        { label: labels.opening, value: fmt.money(statement.opening, true) },
        {
          label: labels.closing,
          value: fmt.money(statement.closing, true),
          delta: {
            text: fmt.signed(statement.net, true),
            tone: pdfToneOf(statement.net),
          },
        },
      ]);
    } else if (statement.loanPrincipal != null) {
      drawHero(layout, {
        label: labels.loanPrincipal,
        value: fmt.money(statement.loanPrincipal, true),
        note: labels.loanPrincipalHint,
      });
    }
    drawKpiStrip(layout, [
      { label: labels.inflow, value: fmt.money(statement.inflow, true) },
      { label: labels.outflow, value: fmt.money(statement.outflow, true) },
      {
        label: labels.net,
        value: fmt.signed(statement.net, true),
        tone: pdfToneOf(statement.net),
      },
      { label: labels.movements, value: String(statement.rows.length) },
    ]);
    drawHighlights(layout, copy.common.highlights, insights.takeaways);

    const points = ledger ? statementBalancePoints(statement) : [];
    if (points.length > 3) {
      drawChartBlock(layout, copy.statement.balanceTitle, 46, (area) =>
        drawTrendChart(layout.doc, area, {
          points,
          step: true,
          axisFormat: fmt.axis,
          axisLabels: [
            { at: 0, text: fmt.day(statement.periodStart) },
            { at: 1, text: fmt.day(statement.periodEnd) },
          ],
          endLabel: fmt.money(statement.closing, true),
        }),
      );
    }
    if (statement.inflow > 0 || statement.outflow > 0) {
      const flows = [
        {
          label: labels.inflow,
          value: statement.inflow,
          valueLabel: fmt.money(statement.inflow, true),
          fill: PDF_FILL_GAIN,
        },
        {
          label: labels.outflow,
          value: statement.outflow,
          valueLabel: fmt.money(statement.outflow, true),
          fill: PDF_FILL_LOSS,
        },
      ];
      drawChartBlock(
        layout,
        copy.statement.flowTitle,
        flows.length * PDF_BAR_ROW,
        (area) => drawRankBars(layout.doc, area, flows, PDF_FILL_GAIN),
      );
    }

    const differences = [
      statement.snapshotDiffers ? labels.snapshotNote : "",
      statement.importedClosingDiffers ? labels.importedNote : "",
    ].filter((note) => note.trim());
    const sums = ledger
      ? fillPdfCopy(copy.statement.match, {
          opening: fmt.money(statement.opening, true),
          net: fmt.signed(statement.net, true),
          closing: fmt.money(statement.closing, true),
        })
      : "";
    drawCallout(
      layout,
      differences.length > 0
        ? copy.statement.checkTitle
        : copy.statement.matchTitle,
      [sums, ...differences],
    );

    if (statement.rows.length === 0) {
      drawNote(layout, labels.empty);
      return;
    }
    const formatLocale = formatLocaleForUiLocale(locale);
    const rows: PdfTableCell[][] = statement.rows.map((row) => [
      reportPdfSafeText(formatDate(row.date, formatLocale)),
      reportPdfSafeText(row.text),
      {
        text: fmt.signed(row.signedAmount, true),
        tone: row.signedAmount > 0 ? "gain" : "none",
      },
      ...(ledger
        ? [
            row.balance == null
              ? REPORT_PDF_MISSING
              : fmt.money(row.balance, true),
          ]
        : []),
    ]);
    await drawTable(layout, {
      title: labels.movements,
      columns: [
        { title: labels.colDate, kind: "text", narrow: true },
        { title: labels.colText, kind: "text" },
        { title: labels.colAmount, kind: "number" },
        ...(ledger
          ? [{ title: labels.colBalance, kind: "number" as const }]
          : []),
      ],
      rows,
      totals: [
        copy.common.total,
        `${labels.inflow} ${fmt.money(statement.inflow, true)} · ${labels.outflow} ${fmt.money(statement.outflow, true)}`,
        {
          text: fmt.signed(statement.net, true),
          tone: pdfToneOf(statement.net),
        },
        ...(ledger ? [fmt.money(statement.closing, true)] : []),
      ],
    });
  });
}
