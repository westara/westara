import "server-only";

import { and, eq, gte, lt, or, sql } from "drizzle-orm";

import { getBridgePageData } from "@/lib/captain/bridge";
import { getBudgetRows } from "@/lib/captain/budget";
import { buildMonthlyTrend } from "@/lib/captain/budget/budget-shared";
import {
  type FireFeeRow,
  type FireMonthlyActual,
  type FireReportData,
  summarizeFireCash,
  summarizeFireFees,
  summarizeFireSpend,
} from "@/lib/captain/calculators/fire-shared";
import { bookedAmountInBase } from "@/lib/captain/ledger/booked-base-amount-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  calendarDayYmdInTimeZone,
  calendarPeriodInTimeZone,
  DEFAULT_CAPTAIN_TIMEZONE,
} from "@/lib/captain/profile/timezone-shared";
import { accounts, transactions } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type { FireReportData } from "@/lib/captain/calculators/fire-shared";

function num(value: string | number | null | undefined): number {
  if (value == null) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function shiftYmdYears(ymd: string, years: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const date = new Date(Date.UTC(y + years, m - 1, d));
  return date.toISOString().slice(0, 10);
}

function nextYmd(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + 1));
  return date.toISOString().slice(0, 10);
}

type FireLedger = {
  /** Fees in the window, one row each. */
  fees: FireFeeRow[];
  /** Every account in scope, by id. */
  accountNames: Map<string, string>;
};

/**
 * One scope, one connection, run beside the bridge and budget loads: the
 * names of the accounts in scope, and the fees booked in the window in the
 * base currency (the fee on buys/sells, see `bookedAmountInBase`, plus
 * standalone fee bookings).
 */
async function readFireLedger(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
  fromYmd: string,
  toExclusiveYmd: string,
  baseCurrency: string,
): Promise<FireLedger> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) {
    return { fees: [], accountNames: new Map() };
  }
  return withHouseholdLedgerDb(scope, async (db) => {
    const [accountRows, rows] = await Promise.all([
      db
        .select({ id: accounts.id, name: accounts.name })
        .from(accounts)
        .where(ledgerUserIdPredicate(accounts.userId, scope.filterUserIds)),
      db
        .select({
          transactionType: transactions.transactionType,
          fee: transactions.fee,
          feeBase: transactions.feeBase,
          currency: transactions.currency,
          fxRate: transactions.fxRate,
          amountEur: transactions.amountEur,
          accountId: transactions.accountId,
        })
        .from(transactions)
        .where(
          and(
            ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
            gte(transactions.transactionDate, fromYmd),
            lt(transactions.transactionDate, toExclusiveYmd),
            or(
              eq(transactions.transactionType, "fee"),
              sql`coalesce(${transactions.fee}, 0) > 0`,
              sql`coalesce(${transactions.feeBase}, 0) > 0`,
            ),
          ),
        ),
    ]);
    const accountNames = new Map(accountRows.map((row) => [row.id, row.name]));
    const fees: FireFeeRow[] = [];
    for (const row of rows) {
      const account = {
        accountId: row.accountId,
        accountName: accountNames.get(row.accountId) ?? null,
      };
      if (row.transactionType === "fee") {
        fees.push({
          kind: "booking",
          ...account,
          amount: Math.abs(num(row.amountEur)),
        });
        continue;
      }
      const fee = bookedAmountInBase({
        base: row.feeBase != null ? num(row.feeBase) : null,
        native: num(row.fee),
        currency: row.currency,
        fxRate: row.fxRate != null ? num(row.fxRate) : null,
        baseCurrency,
      });
      if (fee > 0) fees.push({ kind: "trade", ...account, amount: fee });
    }
    return { fees, accountNames };
  });
}

function monthlyActuals(
  rows: Awaited<ReturnType<typeof getBudgetRows>>,
  years: readonly number[],
): FireMonthlyActual[] {
  return years.flatMap((year) =>
    buildMonthlyTrend(rows, year).map((point) => ({
      year: point.year,
      month: point.month,
      expense: point.actual,
      income: point.incomeActual,
    })),
  );
}

export async function getFireReportData(
  userId: string,
  personFilter: HouseholdPersonFilter,
): Promise<FireReportData> {
  const profile = await getCaptainProfile(userId);
  const timeZone = profile.timezone?.trim() || DEFAULT_CAPTAIN_TIMEZONE;
  const today = calendarDayYmdInTimeZone(timeZone);
  const current = calendarPeriodInTimeZone(timeZone);
  const feesFrom = shiftYmdYears(today, -1);

  const [bridge, budgetRows, ledger] = await Promise.all([
    getBridgePageData(userId, personFilter),
    getBudgetRows(userId, personFilter),
    readFireLedger(
      userId,
      personFilter,
      nextYmd(feesFrom),
      nextYmd(today),
      profile.baseCurrency,
    ),
  ]);

  const spend = summarizeFireSpend(
    monthlyActuals(budgetRows, [current.year - 1, current.year]),
    current,
  );

  const fees = summarizeFireFees(ledger.fees);
  const liquidWealth = bridge.hasFleetData ? bridge.marketAum : 0;
  const cash = bridge.hasFleetData ? bridge.treasury.cashValue : 0;

  return {
    baseCurrency: bridge.baseCurrency,
    liquidWealth,
    sachwerteNet: bridge.illiquidNet,
    wealthIncomplete: bridge.fxRateMissing,
    cash,
    investedValue: Math.max(0, liquidWealth - cash),
    spend,
    fees12m: fees.total,
    feesFrom: nextYmd(feesFrom),
    feesTo: today,
    feeBreakdown: fees.breakdown,
    cashBreakdown: summarizeFireCash(
      bridge.hasFleetData ? bridge.accountLiveMarks : {},
      ledger.accountNames,
    ),
  };
}
