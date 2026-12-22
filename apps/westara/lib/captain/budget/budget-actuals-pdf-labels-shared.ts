/** Map i18n copy onto the Actuals PDF label contract (no jspdf). */

import type { ReportPdfChromeLabels } from "@/lib/captain/reports/pdf/report-pdf-shared";

export type BudgetActualsPdfCopy = {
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
  truncatedCsvHint: string;
};

export type BudgetActualsPdfChromeCopy = Omit<
  ReportPdfChromeLabels,
  "truncatedCsvHint"
>;

export type BudgetActualsPdfLabels = ReportPdfChromeLabels &
  Omit<BudgetActualsPdfCopy, "truncatedCsvHint">;

export function budgetActualsPdfLabelsFromCopy(
  actualsPdf: BudgetActualsPdfCopy,
  pdf: BudgetActualsPdfChromeCopy,
): BudgetActualsPdfLabels {
  return {
    brand: pdf.brand,
    confidential: pdf.confidential,
    personalData: pdf.personalData,
    generatedTemplate: pdf.generatedTemplate,
    footer: pdf.footer,
    footerSecondary: pdf.footerSecondary,
    pageOf: pdf.pageOf,
    showingOf: pdf.showingOf,
    truncatedCsvHint: actualsPdf.truncatedCsvHint,
    refTemplate: pdf.refTemplate,
    title: actualsPdf.title,
    heroLabel: actualsPdf.heroLabel,
    income: actualsPdf.income,
    expenses: actualsPdf.expenses,
    planUsed: actualsPdf.planUsed,
    categories: actualsPdf.categories,
    topExpensesTitle: actualsPdf.topExpensesTitle,
    detailTitle: actualsPdf.detailTitle,
    planVsActualTitle: actualsPdf.planVsActualTitle,
    incomePlanned: actualsPdf.incomePlanned,
    expensePlanned: actualsPdf.expensePlanned,
    netPlanned: actualsPdf.netPlanned,
    colCategory: actualsPdf.colCategory,
    colFlow: actualsPdf.colFlow,
    colPlanned: actualsPdf.colPlanned,
    colActual: actualsPdf.colActual,
    colVariance: actualsPdf.colVariance,
    colShare: actualsPdf.colShare,
    flowIncome: actualsPdf.flowIncome,
    flowExpense: actualsPdf.flowExpense,
  };
}
