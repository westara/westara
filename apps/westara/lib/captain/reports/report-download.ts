import "server-only";

import { getAccountsSettings } from "@/lib/captain/accounts";
import { accountsRowsForSurface } from "@/lib/captain/accounts/accounts-page-shared";
import {
  loanListStatementClosing,
  withLoanListValue,
} from "@/lib/captain/accounts/loan-list-shared";
import { loadBridgePageModel } from "@/lib/captain/bridge/bridge-page-model";
import { getBudgetPageData } from "@/lib/captain/budget";
import { latestStatementByAccountId } from "@/lib/captain/budget/budget-statement-shared";
import { getLatestAccountStatements } from "@/lib/captain/budget/budget-statements";
import { getBudgetTransactionsPage } from "@/lib/captain/budget/budget-transactions";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { listSavingsAccountRefs } from "@/lib/captain/budget/savings-accounts";
import {
  savingsActualParts,
  savingsPeriodWindow,
} from "@/lib/captain/budget/savings-shared";
import { getFleetPageData } from "@/lib/captain/fleet";
import {
  computeFleetTotals,
  partitionFleetRows,
} from "@/lib/captain/fleet/fleet-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import { getIlliquidEnabled } from "@/lib/captain/profile/user-settings";
import { getRecentWatchlistStockScans } from "@/lib/captain/radar/watchlist-stock-scan";
import { getYearEndAumReport } from "@/lib/captain/reports/aum-report";
import { getClosedPositionRows } from "@/lib/captain/reports/closed-positions";
import { getDividendRows } from "@/lib/captain/reports/dividends";
import { getRealizedReportData } from "@/lib/captain/reports/realized-report";
import type {
  ReportDownloadData,
  ReportDownloadPayload,
  ReportDownloadRequest,
} from "@/lib/captain/reports/report-download-shared";
import {
  type HouseholdPersonFilter,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

type LoadInput = {
  userId: string;
  captainName: string;
  person: string | undefined;
  request: ReportDownloadRequest;
};

/** Reads one report, and only that one. Call it after `canViewReports`. */
export async function loadReportDownload(
  input: LoadInput,
): Promise<ReportDownloadPayload> {
  const { baseCurrency } = await getCaptainProfile(input.userId);
  return {
    run: input.request.run,
    baseCurrency,
    data: await loadReportData(input, baseCurrency),
  };
}

async function loadReportData(
  { userId, captainName, person, request }: LoadInput,
  baseCurrency: string,
): Promise<ReportDownloadData> {
  const personFilter = parseHouseholdPersonFilter(person);
  const { year } = request;
  switch (request.id) {
    case "snapshot": {
      const model = await loadBridgePageModel({ userId, person });
      return { id: "snapshot", snapshot: model.snapshotAction };
    }
    case "yearEnd": {
      const { rows, summary, chartSeries } = await getYearEndAumReport(
        userId,
        personFilter,
      );
      return { id: "yearEnd", rows, summary, chartSeries, captainName };
    }
    case "accounts":
      return {
        id: "accounts",
        rows: await loadAccountRows(userId, personFilter, baseCurrency),
      };
    case "budgetPlan": {
      const { rows } = await getBudgetPageData(userId, personFilter);
      return { id: "budgetPlan", year, rows };
    }
    case "budgetActuals": {
      const [{ rows }, bookings, accounts] = await Promise.all([
        getBudgetPageData(userId, personFilter),
        loadYearBookings(userId, year, personFilter),
        listSavingsAccountRefs(userId, personFilter),
      ]);
      const savingsParts = savingsActualParts({
        bookings,
        accounts,
        ...savingsPeriodWindow(year, null),
      });
      return { id: "budgetActuals", year, rows, savingsParts };
    }
    case "holdings": {
      const { rows } = await getFleetPageData(userId, personFilter);
      return {
        id: "holdings",
        rows: partitionFleetRows(rows).equities,
        totalAum: computeFleetTotals(rows).marketValue,
      };
    }
    case "closed": {
      const rows = await getClosedPositionRows(userId, personFilter);
      return {
        id: "closed",
        year,
        rows: rows.filter((row) => row.closeDate.startsWith(String(year))),
      };
    }
    case "dividends":
      return loadDividends(userId, year, personFilter);
    case "realized": {
      const { years, totals, bySymbol } = await getRealizedReportData(
        userId,
        personFilter,
      );
      return { id: "realized", years, totals, breakdown: bySymbol };
    }
    case "ai":
      return {
        id: "ai",
        captainName,
        stocks: await getRecentWatchlistStockScans(userId),
      };
  }
}

/** Konten rows and loan balances as listed, plus Sachwerte when switched on. */
async function loadAccountRows(
  userId: string,
  personFilter: HouseholdPersonFilter,
  baseCurrency: string,
) {
  const [accounts, statements, illiquidEnabled] = await Promise.all([
    getAccountsSettings(userId, personFilter),
    getLatestAccountStatements(userId, 30, personFilter).catch(() => []),
    getIlliquidEnabled(userId),
  ]);
  const closings = latestStatementByAccountId(statements);
  const rows = illiquidEnabled
    ? accounts
    : accountsRowsForSurface(accounts, "registry");
  return rows.map((row) =>
    withLoanListValue(
      row,
      loanListStatementClosing({
        loanClosingBase: row.loanClosingBase,
        statementClosing: closings.get(row.id)?.closingBalance,
        nativeCurrency: row.nativeCurrency,
        baseCurrency,
      }),
      { baseCurrency },
    ),
  );
}

async function loadYearBookings(
  userId: string,
  year: number,
  personFilter: HouseholdPersonFilter,
): Promise<BudgetTransactionRow[]> {
  const rows: BudgetTransactionRow[] = [];
  let cursor: string | null = null;
  do {
    const page = await getBudgetTransactionsPage(
      userId,
      { year, cursor },
      personFilter,
    );
    rows.push(...page.rows);
    cursor = page.hasMore ? page.nextCursor : null;
  } while (cursor);
  return rows;
}

/** The year before is only a fair comparison once this year is over. */
async function loadDividends(
  userId: string,
  year: number,
  personFilter: HouseholdPersonFilter,
): Promise<ReportDownloadData> {
  const all = await getDividendRows(userId, personFilter);
  const inYear = (value: number) =>
    all.filter((row) => row.paymentDate.startsWith(String(value)));
  const previous = inYear(year - 1);
  const comparable = year < new Date().getFullYear() && previous.length > 0;
  return {
    id: "dividends",
    year,
    rows: inYear(year),
    previousYearNetEur: comparable
      ? previous.reduce((sum, row) => sum + row.netEur, 0)
      : null,
  };
}
