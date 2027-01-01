/** Map useReportsCopy → PDF label bags (client-safe pure mapping). */

import type { useAccountsCopy } from "@/hooks/use-accounts-copy";
import type { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { ReportsCopy } from "@/hooks/use-reports-copy";
import type { AccountStatementPdfLabels } from "@/lib/captain/accounts/account-statement-pdf";
import type { AccountsReportPdfLabels } from "@/lib/captain/accounts/accounts-report-pdf";
import type { BudgetReportPdfLabels } from "@/lib/captain/budget/budget-report-pdf";
import type { ClosedReportPdfLabels } from "@/lib/captain/reports/closed-report-pdf";
import type { DividendsReportPdfLabels } from "@/lib/captain/reports/dividends-report-pdf";
import type { ReportPdfChromeLabels } from "@/lib/captain/reports/pdf/report-pdf-shared";
import type { RealizedReportPdfLabels } from "@/lib/captain/reports/realized-report-pdf";
import type { YearEndAumPdfLabels } from "@/lib/captain/reports/year-end-aum-export";

function chromeFromReportsCopy(copy: ReportsCopy): ReportPdfChromeLabels {
  return {
    brand: copy.common.pdfBrand,
    confidential: copy.common.pdfConfidential,
    personalData: copy.common.pdfPersonalData,
    generatedTemplate: copy.common.pdfGenerated,
    footer: copy.common.pdfFooter,
    footerSecondary: copy.common.pdfFooterSecondary,
    pageOf: copy.common.pdfPageOf,
    showingOf: copy.common.pdfShowingOf,
    truncatedCsvHint: copy.common.pdfTruncatedCsv,
    refTemplate: copy.common.pdfRef,
  };
}

export function yearEndAumPdfLabelsFromCopy(
  copy: ReportsCopy,
): YearEndAumPdfLabels {
  return {
    ...chromeFromReportsCopy(copy),
    title: copy.aum.pdf.title,
    heroLabel: copy.aum.pdf.heroLabel,
    allTimeGrowth: copy.aum.kpi.allTimeGrowth,
    bestYoy: copy.aum.kpi.bestYoy,
    worstYoy: copy.aum.kpi.worstYoy,
    chartTitle: copy.aum.pdf.chartTitle,
    colYear: copy.common.year,
    colStocks: copy.common.stocks,
    colBtc: copy.common.btc,
    colCash: copy.common.cash,
    colTaxRefund: copy.common.taxRefund,
    colTotal: copy.common.totalAum,
    colYoy: copy.common.yoyPct,
    exactDec31: copy.aum.pdf.exactDec31,
    nearYearEnd: copy.aum.pdf.nearYearEnd,
  };
}

export function closedReportPdfLabelsFromCopy(
  copy: ReportsCopy,
): ClosedReportPdfLabels {
  return {
    ...chromeFromReportsCopy(copy),
    title: copy.closed.pdf.title,
    heroLabel: copy.closed.pdf.heroLabel,
    closes: copy.closed.kpi.closes,
    grossPnl: copy.closed.kpi.totalRealized,
    avgHold: copy.closed.kpi.avgHold,
    dividends: copy.closed.kpi.dividendsNet,
    fees: copy.closed.pdf.feesLine,
    winLossHint: copy.closed.pdf.winLossHint,
    topWinners: copy.closed.pdf.topWinners,
    topLosers: copy.closed.pdf.topLosers,
    detailTitle: copy.closed.pdf.detailTitle,
    colSymbol: copy.closed.columnLabel("symbol"),
    colAccount: copy.closed.columnLabel("account"),
    colClose: copy.closed.columnLabel("closeDate"),
    colDays: copy.closed.columnLabel("holdingDays"),
    colNet: copy.closed.columnLabel("netPnl"),
    colPct: copy.closed.columnLabel("grossPnlPct"),
    daysUnit: copy.common.days,
    scopeLine: copy.closed.pdf.scopeLine,
  };
}

export function dividendsReportPdfLabelsFromCopy(
  copy: ReportsCopy,
): DividendsReportPdfLabels {
  return {
    ...chromeFromReportsCopy(copy),
    title: copy.dividends.pdf.title,
    heroLabel: copy.dividends.pdf.heroLabel,
    gross: copy.common.gross,
    withholding: copy.common.withholding,
    taxRate: copy.dividends.pdf.taxRate,
    payers: copy.dividends.pdf.payers,
    topPayers: copy.dividends.pdf.topPayers,
    detailTitle: copy.dividends.pdf.detailTitle,
    colDate: copy.dividends.columnLabel("paymentDate"),
    colSymbol: copy.dividends.columnLabel("symbol"),
    colAccount: copy.dividends.columnLabel("account"),
    colGross: copy.dividends.columnLabel("grossEur"),
    colTax: copy.dividends.columnLabel("withholdingTax"),
    colNet: copy.dividends.columnLabel("netEur"),
  };
}

export function realizedReportPdfLabelsFromCopy(
  copy: ReportsCopy,
): RealizedReportPdfLabels {
  return {
    ...chromeFromReportsCopy(copy),
    title: copy.realized.pdf.title,
    heroLabel: copy.realized.pdf.heroLabel,
    allTimeGross: copy.realized.kpi.allTimeGross,
    allTimeNet: copy.realized.kpi.allTimeNet,
    ytdGross: copy.realized.kpi.ytdGross(new Date().getFullYear()),
    ytdNet: copy.realized.kpi.ytdNet(new Date().getFullYear()),
    sells: copy.realized.kpi.sells,
    years: copy.realized.kpi.years,
    chartTitle: copy.realized.pdf.chartTitle,
    detailTitle: copy.realized.pdf.detailTitle,
    colYear: copy.realized.summary.year,
    colSells: copy.realized.summary.sells,
    colWinLoss: copy.realized.summary.winLoss,
    colGross: copy.realized.summary.grossPnl,
    colGrossPct: copy.realized.summary.grossPct,
    colNet: copy.realized.summary.netPnl,
    colNetPct: copy.realized.summary.netPct,
    colAvgHold: copy.realized.summary.avgHold,
    daysUnit: copy.common.days,
  };
}

type AccountsCopy = ReturnType<typeof useAccountsCopy>;

export function accountsReportPdfLabelsFromCopy(
  copy: AccountsCopy,
): AccountsReportPdfLabels {
  const p = copy.pdf;
  return {
    brand: p.brand,
    confidential: p.confidential,
    personalData: p.personalData,
    generatedTemplate: p.generatedTemplate,
    footer: p.footer,
    footerSecondary: p.footerSecondary,
    pageOf: p.pageOf,
    showingOf: p.showingOf,
    truncatedCsvHint: p.truncatedCsvHint,
    refTemplate: p.refTemplate,
    title: p.title,
    heroLabel: p.heroLabel,
    accounts: p.accounts,
    holdings: p.holdings,
    events: p.events,
    cash: p.cash,
    equities: p.equities,
    btc: p.btc,
    compositionTitle: p.compositionTitle,
    detailTitle: p.detailTitle,
    colAccount: copy.table.account,
    colType: copy.table.type,
    colOwner: copy.table.owner,
    colHoldings: copy.table.holdings,
    colEvents: copy.table.events,
    colValue: copy.table.value,
    colCurrency: p.colCurrency,
  };
}

export function accountStatementPdfLabelsFromCopy(
  copy: AccountsCopy,
): AccountStatementPdfLabels {
  const { pdf } = copy.statement;
  return {
    brand: pdf.brand,
    confidential: pdf.confidential,
    personalData: pdf.personalData,
    generatedTemplate: pdf.generated,
    footer: pdf.footer,
    footerSecondary: pdf.footerSecondary,
    pageOf: pdf.pageOf,
    showingOf: pdf.showingOf,
    truncatedCsvHint: pdf.truncatedCsv,
    refTemplate: pdf.ref,
    title: pdf.title,
    opening: pdf.opening,
    closing: pdf.closing,
    inflow: pdf.inflow,
    outflow: pdf.outflow,
    net: pdf.net,
    movements: pdf.movements,
    colDate: pdf.colDate,
    colText: pdf.colText,
    colAmount: pdf.colAmount,
    colBalance: pdf.colBalance,
    empty: pdf.empty,
    snapshotNote: pdf.snapshotNote,
    importedNote: pdf.importedNote,
    loanPrincipal: pdf.loanPrincipal,
    loanPrincipalHint: pdf.loanPrincipalHint,
  };
}

type BudgetCopy = ReturnType<typeof useBudgetCopy>;

export function budgetPlanPdfLabelsFromCopy(
  copy: BudgetCopy,
): BudgetReportPdfLabels {
  return copy.pdf;
}

/** Category slug → name, for the lines of one budget year. */
export function budgetPdfCategoryLabels(
  copy: BudgetCopy,
  rows: readonly { year: number; category: string }[],
  year: number,
): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const row of rows) {
    if (row.year !== year) continue;
    labels[row.category] ??= copy.categoryLabel(row.category);
  }
  return labels;
}
