/** Client-safe household snapshot PDF — family wealth briefing. */

import {
  formatSnapshotMomChip,
  formatSnapshotPeriodLabel,
  hasSnapshotYtdSignal,
  rankActivityForSnapshotPdf,
  rankHoldingsForSnapshotPdf,
  rankSpendCategoriesForSnapshotPdf,
} from "@/lib/captain/bridge/household-snapshot-briefing-shared";
import {
  canSharePdfFile,
  formatSnapshotCashOnHandLabel,
  type HouseholdSnapshotExportInput,
  type HouseholdSnapshotPdfLabels,
  hasHouseholdSnapshotSignal,
  hasNonZeroMoney,
  hasPositiveMoney,
  householdSnapshotFilename,
  resolveSnapshotLayout,
} from "@/lib/captain/bridge/household-snapshot-export-shared";
import {
  allocationBarHeight,
  drawAllocationBar,
  drawRankBars,
  drawSignedColumns,
  PDF_BAR_ROW,
} from "@/lib/captain/reports/pdf/design/pdf-charts";
import {
  composeReportPdf,
  drawChartBlock,
  drawHero,
  drawHighlights,
  drawKpiStrip,
  drawNote,
  drawTable,
  drawVerdict,
  type PdfHeroInput,
  type PdfKpi,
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
  pdfSavingsRatePct,
  pdfShareOf,
  pdfSharesTo100,
  snapshotInsights,
} from "@/lib/captain/reports/pdf/design/pdf-insights";
import {
  PDF_FILL_BTC,
  PDF_FILL_XBT,
  type PdfFill,
  pdfSeriesFill,
} from "@/lib/captain/reports/pdf/design/pdf-tokens";
import {
  exportReportPdfBuild,
  reportPdfAttachDebugMeta,
  runReportPdfBuild,
} from "@/lib/captain/reports/pdf/report-pdf-pipeline";
import type { ReportPdfResult } from "@/lib/captain/reports/pdf/report-pdf-result-shared";
import { reportPdfFail } from "@/lib/captain/reports/pdf/report-pdf-result-shared";
import {
  type ReportPdfBuild,
  type ReportPdfChromeLabels,
  reportPdfSafeText,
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
  const { locale } = input;
  const fmt = createPdfFormat(locale, input.baseCurrency);
  const copy = await loadReportPdfCopy(locale);
  const view = resolveSnapshotLayout(input);
  const filename = householdSnapshotFilename(input, labels);
  const wealth = view.showWealth ? input.totalAum : null;
  const showMonth = view.showHouseholdMonth;
  const treasury = view.showTreasury ? input.treasury : null;
  const ranked = rankHoldingsForSnapshotPdf(input.allocationHoldings);
  // Cash is not a position; it has its own part in the split.
  const holdings = ranked.filter((row) => row.kind !== "cash");
  const spend = rankSpendCategoriesForSnapshotPdf(input.topSpendCategories);
  const activity = rankActivityForSnapshotPdf(input.recentActivity);
  const holdingName = (row: (typeof holdings)[number]) => {
    if (row.kind === "other") return labels.holdingsOther;
    if (row.kind === "btc") return "Bitcoin BTC";
    if (row.kind === "xbt") return "Bitcoin XBT";
    const name = row.name?.trim();
    return reportPdfSafeText(name ? `${row.symbol} · ${name}` : row.symbol);
  };
  const signedCell = (value: number): PdfTableCell => ({
    text: fmt.signed(value),
    tone: pdfToneOf(value),
  });

  const frame: ReportPdfFrame = {
    title: labels.documentTitle,
    periodLabel: formatSnapshotPeriodLabel(input.year, input.month, locale),
    context: [input.householdName, input.personScopeLabel],
    documentRef: filename.replace(/\.pdf$/i, ""),
    generatedAt: input.generatedAt ?? new Date(),
    asOf: input.marketAsOf
      ? fillPdfCopy(copy.common.asOf, { date: fmt.day(input.marketAsOf) })
      : null,
    locale,
    labels: chromeLabelsFromSnapshot(labels),
  };

  const cashLabel = formatSnapshotCashOnHandLabel(input.cashCurrencies, labels);
  const cashKpi: PdfKpi | null =
    view.heroKind !== "cash_on_hand" && hasPositiveMoney(input.cashOnHand)
      ? { label: cashLabel, value: fmt.money(input.cashOnHand) }
      : null;
  const hero = (): PdfHeroInput => {
    if (view.heroKind === "ready_to_assign") {
      return {
        label: labels.readyToAssign,
        value: fmt.money(input.envelopeAvailable),
      };
    }
    if (view.heroKind === "cash_on_hand") {
      return { label: cashLabel, value: fmt.money(input.cashOnHand) };
    }
    const values = view.showTrend
      ? (input.trend?.values ?? []).filter((v) => Number.isFinite(v) && v > 0)
      : [];
    const first = values[0];
    const last = values.at(-1);
    const trend = values.length >= 2 ? input.trend?.trendPct : null;
    const day = hasNonZeroMoney(input.dayChange) ? input.dayChange : null;
    const drivers = (input.dayDriverSymbols ?? [])
      .map((symbol) => symbol.trim())
      .filter(Boolean)
      .slice(0, 3)
      .join(", ");
    return {
      label: labels.familyWealth,
      value: fmt.money(input.totalAum),
      delta:
        trend == null
          ? null
          : {
              text: fmt.change(trend),
              tone: pdfToneOf(trend),
              basis: copy.common.last30Days,
            },
      note:
        day == null
          ? null
          : `${labels.today}: ${fmt.signed(day)}${drivers ? ` · ${drivers}` : ""}`,
      spark:
        first != null && last != null && values.length >= 2
          ? {
              values,
              title: labels.netWorthTrend,
              start: fmt.money(first),
              end: fmt.money(last),
            }
          : null,
    };
  };

  return composeReportPdf(frame, filename, async (layout) => {
    const [largest] = holdings.filter((row) => row.kind !== "other");
    const [topSpend] = spend;
    const insights = snapshotInsights(copy.snapshot, fmt, {
      wealth,
      trendPct: input.trend?.trendPct ?? null,
      month: input.month,
      netActual: showMonth ? input.netActual : null,
      incomeActual: showMonth ? input.incomeActual : null,
      expenseActual: showMonth ? input.expenseActual : null,
      expensePlanned: showMonth ? input.expensePlanned : null,
      largest:
        wealth != null && largest
          ? { name: holdingName(largest), pct: largest.pct }
          : null,
      topSpend:
        showMonth && topSpend
          ? {
              category: reportPdfSafeText(topSpend.category),
              amount: topSpend.actual,
            }
          : null,
      cashPct: treasury?.cashPct ?? null,
    });
    drawVerdict(layout, insights.verdict);
    drawHero(layout, hero());

    const kpis: Array<PdfKpi | null> = [];
    const planDelta = (
      actual: number | null,
      planned: number | null,
      higherIsGood: boolean,
    ) => {
      if (actual == null || planned == null || planned <= 0) return null;
      const gap = actual - planned;
      return {
        text: fmt.signed(gap),
        tone: pdfToneOf(higherIsGood ? gap : -gap),
        basis: copy.common.vsPlan,
      };
    };
    if (showMonth && input.incomeActual != null) {
      kpis.push({
        label: labels.income,
        value: fmt.money(input.incomeActual),
        delta: planDelta(input.incomeActual, input.incomePlanned, true),
      });
    }
    if (showMonth && input.expenseActual != null) {
      kpis.push({
        label: labels.spent,
        value: fmt.money(input.expenseActual),
        delta: planDelta(input.expenseActual, input.expensePlanned, false),
      });
    }
    if (view.showWealth && input.openPnl != null) {
      kpis.push({
        label: labels.unrealized,
        value: fmt.signed(input.openPnl),
        tone: pdfToneOf(input.openPnl),
        delta:
          input.openPnlPct == null
            ? null
            : {
                text: fmt.change(input.openPnlPct),
                tone: pdfToneOf(input.openPnlPct),
                basis: copy.common.vsCost,
              },
      });
    }
    if (view.showWealth && input.realizedYtdPnl != null) {
      kpis.push({
        label: labels.realizedYtd,
        value: fmt.signed(input.realizedYtdPnl),
        tone: pdfToneOf(input.realizedYtdPnl),
        delta:
          input.realizedYtdPct == null
            ? null
            : {
                text: fmt.change(input.realizedYtdPct),
                tone: pdfToneOf(input.realizedYtdPct),
                basis: copy.common.vsCost,
              },
      });
    }
    kpis.push(cashKpi);
    drawKpiStrip(layout, kpis.filter((item) => item != null).slice(0, 4));
    drawHighlights(layout, copy.common.highlights, insights.takeaways);

    if (treasury) {
      const parts: Array<{ label: string; value: number; fill: PdfFill }> = [
        {
          label: labels.equities,
          value: treasury.equitiesValue,
          fill: pdfSeriesFill(0),
        },
        { label: "Bitcoin BTC", value: treasury.btcValue, fill: PDF_FILL_BTC },
        {
          label: "Bitcoin XBT",
          value: treasury.xbtValue ?? 0,
          fill: PDF_FILL_XBT,
        },
        {
          label: labels.cash,
          value: treasury.cashValue,
          fill: pdfSeriesFill(1),
        },
      ].filter((part) => part.value > 0);
      const shares = pdfSharesTo100(parts.map((part) => part.value));
      drawChartBlock(
        layout,
        labels.allocation,
        allocationBarHeight(parts.length),
        (area) =>
          drawAllocationBar(
            layout.doc,
            area,
            parts.map((part, index) => ({
              ...part,
              valueLabel: fmt.money(part.value),
              shareLabel: fmt.share(shares[index]),
            })),
          ),
      );
    }

    const months = showMonth ? (input.cashflowTrend ?? []) : [];
    if (months.length >= 2) {
      drawChartBlock(layout, labels.cashflowTrend, 42, (area) =>
        drawSignedColumns(layout.doc, area, {
          categories: months.map((row) => reportPdfSafeText(row.label)),
          values: months.map((row) => row.netActual),
          axisFormat: fmt.axis,
          valueFormat: (value) => fmt.signed(value),
        }),
      );
    }

    if (showMonth) {
      const rows = [
        [labels.income, input.incomeActual, input.incomePlanned],
        [labels.spent, input.expenseActual, input.expensePlanned],
      ] as const;
      const mom = formatSnapshotMomChip(input, labels);
      await drawTable(layout, {
        title: labels.sectionMonth,
        columns: [
          { title: "", kind: "text" },
          { title: labels.actual, kind: "number" },
          { title: labels.planned, kind: "number" },
          { title: labels.colOfPlan, kind: "number" },
        ],
        rows: rows
          .filter(([, actual, planned]) => actual != null || planned != null)
          .map(([label, actual, planned]) => [
            label,
            fmt.money(actual),
            fmt.money(planned),
            actual != null && planned != null
              ? fmt.share(pdfShareOf(actual, planned))
              : fmt.share(null),
          ]),
        totals:
          input.netActual == null
            ? null
            : [labels.net, signedCell(input.netActual), "", ""],
        note: [
          mom,
          hasNonZeroMoney(input.contractsCommittedMonthly)
            ? `${labels.committed}: ${fmt.money(input.contractsCommittedMonthly)}`
            : null,
        ]
          .filter(Boolean)
          .join(" · "),
      });
    }

    if (spend.length > 0 && showMonth) {
      drawChartBlock(
        layout,
        labels.topCategory,
        spend.length * PDF_BAR_ROW,
        (area) =>
          drawRankBars(
            layout.doc,
            area,
            spend.map((row) => ({
              label: reportPdfSafeText(row.category),
              value: row.actual,
              valueLabel: fmt.money(row.actual),
              shareLabel:
                input.expenseActual != null
                  ? fmt.share(pdfShareOf(row.actual, input.expenseActual))
                  : undefined,
            })),
            pdfSeriesFill(0),
          ),
      );
    }

    if (view.showWealth) {
      await drawTable(layout, {
        title: labels.sectionHoldings,
        columns: [
          { title: labels.colHolding, kind: "text" },
          { title: labels.colValue, kind: "number" },
          { title: labels.colWeight, kind: "number" },
        ],
        rows: holdings.map((row) => [
          holdingName(row),
          fmt.money(row.value),
          fmt.share(row.pct),
        ]),
        totals: [
          copy.common.total,
          fmt.money(holdings.reduce((sum, row) => sum + row.value, 0)),
          fmt.share(holdings.reduce((sum, row) => sum + row.pct, 0)),
        ],
      });
    }

    if (showMonth && hasSnapshotYtdSignal(input.cashflowYtd)) {
      const ytd = input.cashflowYtd;
      const rate = pdfSavingsRatePct(ytd.incomeActual, ytd.expenseActual);
      const ofPlan =
        ytd.expensePlanned > 0
          ? fillPdfCopy(labels.ofPlanTemplate, {
              pct: fmt.share(pdfShareOf(ytd.expenseActual, ytd.expensePlanned)),
            })
          : "";
      await drawTable(layout, {
        title: labels.ytd,
        columns: [
          { title: "", kind: "text" },
          { title: labels.colAmount, kind: "number" },
          { title: "", kind: "number" },
        ],
        rows: [
          [labels.income, fmt.money(ytd.incomeActual), ""],
          [labels.spent, fmt.money(ytd.expenseActual), ofPlan],
        ],
        totals: [
          labels.net,
          signedCell(ytd.netActual),
          rate == null ? "" : `${fmt.share(rate)} ${copy.common.ofIncome}`,
        ],
      });
    }

    await drawTable(layout, {
      title: labels.sectionActivity,
      columns: [
        { title: labels.colDate, kind: "text", narrow: true },
        { title: labels.colActivity, kind: "text" },
        { title: labels.colAmount, kind: "number" },
      ],
      rows: activity.map((row) => [
        fmt.day(row.date),
        reportPdfSafeText(row.title),
        signedCell(row.amount),
      ]),
      totals: [
        copy.common.total,
        "",
        signedCell(activity.reduce((sum, row) => sum + row.amount, 0)),
      ],
    });
    for (const line of (input.illiquidFootnotes ?? []).slice(0, 8)) {
      drawNote(layout, line);
    }
  });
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
