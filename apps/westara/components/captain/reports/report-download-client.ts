/** Builds and saves the PDF for one loaded report. No React here. */

import {
  buildFleetReportPdfLabels,
  rowsWithWeight,
} from "@/components/captain/fleet/fleet-page-client-shared";
import type { useAccountsCopy } from "@/hooks/use-accounts-copy";
import type { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import type { useFleetCopy } from "@/hooks/use-fleet-copy";
import type { ReportsCopy } from "@/hooks/use-reports-copy";
import { ACCOUNT_TYPE_VALUES } from "@/lib/captain/accounts/account-type-mapping-shared";
import { householdSnapshotPdfLabelsFromCopy } from "@/lib/captain/bridge/household-snapshot-export-shared";
import { formatCashTreasuryLabel } from "@/lib/captain/bridge/treasury-shared";
import { budgetActualsPdfLabelsFromCopy } from "@/lib/captain/budget/budget-actuals-pdf-labels-shared";
import {
  accountsReportPdfLabelsFromCopy,
  budgetPdfCategoryLabels,
  budgetPlanPdfLabelsFromCopy,
  closedReportPdfLabelsFromCopy,
  dividendsReportPdfLabelsFromCopy,
  realizedReportPdfLabelsFromCopy,
  yearEndAumPdfLabelsFromCopy,
} from "@/lib/captain/reports/pdf/report-pdf-labels-from-copy";
import type { ReportPdfResult } from "@/lib/captain/reports/pdf/report-pdf-result-shared";
import type { ReportDownloadPayload } from "@/lib/captain/reports/report-download-shared";
import type { CaptainLocale } from "@/lib/i18n/config";

export type ReportDownloadCopy = {
  accounts: ReturnType<typeof useAccountsCopy>;
  budget: ReturnType<typeof useBudgetCopy>;
  familyWealth: ReturnType<typeof useFamilyWealthCopy>;
  fleet: ReturnType<typeof useFleetCopy>;
  reports: ReportsCopy;
};

type DownloadInput = {
  payload: ReportDownloadPayload;
  locale: CaptainLocale;
  copy: ReportDownloadCopy;
};

export async function downloadReport(
  input: DownloadInput,
): Promise<"done" | "empty" | "failed"> {
  try {
    const result = await exportReport(input);
    if (!result) return "empty";
    if (result.ok) return "done";
    return result.error.code === "empty_rows" ? "empty" : "failed";
  } catch {
    return "failed";
  }
}

/** Null when the book has nothing for this report. */
async function exportReport({
  payload: { data, baseCurrency },
  locale,
  copy,
}: DownloadInput): Promise<ReportPdfResult | null> {
  switch (data.id) {
    case "snapshot": {
      if (!data.snapshot) return null;
      const { exportHouseholdSnapshotPdf } = await import(
        "@/lib/captain/bridge/household-snapshot-export"
      );
      return exportHouseholdSnapshotPdf(
        data.snapshot,
        householdSnapshotPdfLabelsFromCopy(copy.familyWealth),
      );
    }
    case "yearEnd": {
      const { exportYearEndAumPdf } = await import(
        "@/lib/captain/reports/year-end-aum-export"
      );
      return exportYearEndAumPdf({
        rows: [...data.rows].sort((a, b) => b.year - a.year),
        summary: data.summary,
        chartSeries: data.chartSeries,
        captainName: data.captainName,
        cashLabel: formatCashTreasuryLabel(
          [baseCurrency],
          copy.reports.common.cash,
        ),
        baseCurrency,
        locale,
        labels: yearEndAumPdfLabelsFromCopy(copy.reports),
      });
    }
    case "accounts": {
      const { exportAccountsReportPdf } = await import(
        "@/lib/captain/accounts/accounts-report-pdf"
      );
      return exportAccountsReportPdf({
        rows: data.rows,
        typeLabels: Object.fromEntries(
          ACCOUNT_TYPE_VALUES.map((type) => [
            type,
            copy.accounts.accountTypeLabel(type),
          ]),
        ),
        locale,
        baseCurrency,
        labels: accountsReportPdfLabelsFromCopy(copy.accounts),
      });
    }
    case "budgetPlan": {
      const { exportBudgetReportPdf } = await import(
        "@/lib/captain/budget/budget-report-pdf"
      );
      return exportBudgetReportPdf({
        rows: data.rows,
        year: data.year,
        categoryLabels: budgetPdfCategoryLabels(
          copy.budget,
          data.rows,
          data.year,
        ),
        locale,
        labels: budgetPlanPdfLabelsFromCopy(copy.budget),
      });
    }
    case "budgetActuals": {
      const { exportBudgetActualsReportPdf } = await import(
        "@/lib/captain/budget/budget-actuals-report-pdf"
      );
      return exportBudgetActualsReportPdf({
        rows: data.rows,
        period: { year: data.year, month: null },
        categoryLabels: budgetPdfCategoryLabels(
          copy.budget,
          data.rows,
          data.year,
        ),
        locale,
        labels: budgetActualsPdfLabelsFromCopy(
          copy.budget.actualsPdf,
          copy.budget.pdf,
        ),
        savingsParts: data.savingsParts,
      });
    }
    case "holdings": {
      const { exportFleetReportPdf } = await import(
        "@/lib/captain/fleet/fleet-report-pdf"
      );
      return exportFleetReportPdf({
        rows: rowsWithWeight(data.rows, data.totalAum),
        totalAum: data.totalAum,
        locale,
        baseCurrency,
        labels: buildFleetReportPdfLabels(copy.fleet),
      });
    }
    case "closed": {
      const { exportClosedReportPdf } = await import(
        "@/lib/captain/reports/closed-report-pdf"
      );
      return exportClosedReportPdf({
        rows: data.rows,
        year: data.year,
        locale,
        baseCurrency,
        labels: closedReportPdfLabelsFromCopy(copy.reports),
      });
    }
    case "dividends": {
      const { exportDividendsReportPdf } = await import(
        "@/lib/captain/reports/dividends-report-pdf"
      );
      return exportDividendsReportPdf({
        rows: data.rows,
        year: data.year,
        previousYearNetEur: data.previousYearNetEur,
        locale,
        baseCurrency,
        labels: dividendsReportPdfLabelsFromCopy(copy.reports),
      });
    }
    case "realized": {
      const { exportRealizedReportPdf } = await import(
        "@/lib/captain/reports/realized-report-pdf"
      );
      const { kpi } = copy.reports.realized;
      return exportRealizedReportPdf({
        years: data.years,
        totals: data.totals,
        breakdown: data.breakdown,
        locale,
        labels: {
          ...realizedReportPdfLabelsFromCopy(copy.reports),
          ytdGross: kpi.ytdGross(data.totals.ytdYear),
          ytdNet: kpi.ytdNet(data.totals.ytdYear),
        },
      });
    }
    case "ai": {
      const { exportIntelligencePdf } = await import(
        "@/lib/captain/ai/ai-intelligence-pdf-export"
      );
      return exportIntelligencePdf({
        kind: "stock",
        captainName: data.captainName,
        stocks: data.stocks,
        locale,
      });
    }
  }
}
