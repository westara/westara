/** Client-safe request and payload of one Berichte download. */

import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import type { StockIntelligenceResult } from "@/lib/captain/ai/ai-intelligence-shared";
import type { HouseholdSnapshotExportInput } from "@/lib/captain/bridge/household-snapshot-export-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import type { SavingsActualParts } from "@/lib/captain/budget/savings-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import type {
  YearEndAumRow,
  YearEndAumSummary,
  YearEndChartPoint,
} from "@/lib/captain/reports/aum-report-shared";
import type { ClosedPositionRow } from "@/lib/captain/reports/closed-positions-shared";
import type { DividendRow } from "@/lib/captain/reports/dividends-shared";
import type {
  RealizedReportTotals,
  RealizedYearSummary,
} from "@/lib/captain/reports/realized-report-shared";

/** The account statement loads through its own API, so it is not listed. */
export const REPORT_DOWNLOAD_IDS = [
  "snapshot",
  "yearEnd",
  "accounts",
  "budgetPlan",
  "budgetActuals",
  "holdings",
  "closed",
  "dividends",
  "realized",
  "ai",
] as const;

export type ReportDownloadId = (typeof REPORT_DOWNLOAD_IDS)[number];

export type ReportDownloadRequest = {
  id: ReportDownloadId;
  year: number;
  /** Names this click, so an old answer never starts a second download. */
  run: string;
};

export type ReportDownloadData =
  | { id: "snapshot"; snapshot: HouseholdSnapshotExportInput | null }
  | {
      id: "yearEnd";
      rows: YearEndAumRow[];
      summary: YearEndAumSummary;
      chartSeries: YearEndChartPoint[];
      captainName: string;
    }
  | { id: "accounts"; rows: AccountSettingsRow[] }
  | { id: "budgetPlan"; year: number; rows: BudgetEntryRow[] }
  | {
      id: "budgetActuals";
      year: number;
      rows: BudgetEntryRow[];
      savingsParts: SavingsActualParts;
    }
  | { id: "holdings"; rows: FleetRow[]; totalAum: number }
  | { id: "closed"; year: number; rows: ClosedPositionRow[] }
  | {
      id: "dividends";
      year: number;
      rows: DividendRow[];
      previousYearNetEur: number | null;
    }
  | {
      id: "realized";
      years: RealizedYearSummary[];
      totals: RealizedReportTotals;
      breakdown: { symbol: string; net: number }[];
    }
  | { id: "ai"; stocks: StockIntelligenceResult[]; captainName: string };

export type ReportDownloadPayload = {
  run: string;
  baseCurrency: string;
  data: ReportDownloadData;
};

export const REPORT_YEAR_CHOICES = 6;

/** This year first, then the five before it. */
export function reportYearOptions(currentYear: number): number[] {
  return Array.from(
    { length: REPORT_YEAR_CHOICES },
    (_, index) => currentYear - index,
  );
}

/** A name for one click. */
export function newReportRun(): string {
  return Date.now().toString(36);
}

const PDF_PARAM = "pdf";
const YEAR_PARAM = "year";
const RUN_PARAM = "run";
const RUN_PATTERN = /^[a-z0-9]{1,24}$/;

export function parseReportDownloadRequest(
  params: Record<string, string | string[] | undefined>,
  currentYear: number,
): ReportDownloadRequest | null {
  const id = REPORT_DOWNLOAD_IDS.find((entry) => entry === params[PDF_PARAM]);
  const run = params[RUN_PARAM];
  if (!id || typeof run !== "string" || !RUN_PATTERN.test(run)) return null;
  const year = Number(params[YEAR_PARAM]);
  return {
    id,
    run,
    year: reportYearOptions(currentYear).includes(year) ? year : currentYear,
  };
}

/** `/reports` with the download asked for; the person filter stays. */
export function reportDownloadHref(
  request: ReportDownloadRequest,
  currentSearch: string,
): string {
  const params = reportsSearchWithoutDownload(currentSearch);
  params.set(PDF_PARAM, request.id);
  params.set(YEAR_PARAM, String(request.year));
  params.set(RUN_PARAM, request.run);
  return `/reports?${params.toString()}`;
}

export function reportsHrefWithoutDownload(currentSearch: string): string {
  const search = reportsSearchWithoutDownload(currentSearch).toString();
  return search ? `/reports?${search}` : "/reports";
}

function reportsSearchWithoutDownload(currentSearch: string): URLSearchParams {
  const params = new URLSearchParams(currentSearch);
  params.delete(PDF_PARAM);
  params.delete(YEAR_PARAM);
  params.delete(RUN_PARAM);
  return params;
}
