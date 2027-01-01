import "server-only";

import { and, eq, gte, inArray } from "drizzle-orm";

import { repairBridgeAumTape } from "@/lib/captain/bridge/family-wealth-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  calendarDayYmdInTimeZone,
  DEFAULT_CAPTAIN_TIMEZONE,
} from "@/lib/captain/profile/timezone-shared";
import { getAumSeries } from "@/lib/captain/reports/aum-series";
import {
  loadBenchmarkBars,
  scheduleBenchmarkHistoryRefresh,
} from "@/lib/captain/reports/benchmark-history";
import {
  BENCHMARK_CURRENCY,
  BENCHMARK_INDEXES,
  BENCHMARK_TRANSACTION_TYPES,
  type BenchmarkBar,
  type BenchmarkIndexId,
  type BenchmarkLogbookRow,
  type BenchmarkReportData,
  type BenchmarkWealthPoint,
  buildBenchmarkFlows,
  normalizeBenchmarkBars,
  normalizeBenchmarkWealth,
} from "@/lib/captain/reports/benchmark-shared";
import { accounts, transactions } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type { BenchmarkReportData } from "@/lib/captain/reports/benchmark-shared";

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * The nightly tape Übersicht draws, last year, with unpriced nights repaired.
 * Legacy nights without a cash / Finanzwerte split are left out.
 */
async function loadBenchmarkWealth(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
): Promise<BenchmarkWealthPoint[]> {
  const series = await getAumSeries(actorUserId, "1y", personFilter);
  const nights: BenchmarkWealthPoint[] = [];
  for (const point of repairBridgeAumTape(series)) {
    if (!point.date || point.investedAum == null) continue;
    nights.push({
      date: point.date,
      total: point.totalAum,
      invested: point.investedAum,
    });
  }
  return normalizeBenchmarkWealth(nights);
}

async function loadBenchmarkLogbook(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
): Promise<BenchmarkLogbookRow[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  // Wealth series covers 1y; bound SQL scan to 400 days so old ledger history
  // is never scanned only to be discarded in JS.
  const cutoff = new Date(Date.now() - 400 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const rows = await withHouseholdLedgerDb(scope, (db) =>
    db
      .select({
        accountType: accounts.accountType,
        symbol: transactions.symbol,
        transactionType: transactions.transactionType,
        transactionDate: transactions.transactionDate,
        quantity: transactions.quantity,
        amountEur: transactions.amountEur,
        currency: transactions.currency,
        fxRate: transactions.fxRate,
        fee: transactions.fee,
        feeBase: transactions.feeBase,
        tax: transactions.tax,
        taxBase: transactions.taxBase,
      })
      .from(transactions)
      .leftJoin(accounts, eq(accounts.id, transactions.accountId))
      .where(
        and(
          ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
          gte(transactions.transactionDate, cutoff),
          inArray(transactions.transactionType, [
            ...BENCHMARK_TRANSACTION_TYPES,
          ]),
        ),
      ),
  );
  return rows.map((row) => ({
    accountType: row.accountType ?? null,
    symbol: row.symbol,
    transactionType: row.transactionType,
    transactionDate: String(row.transactionDate),
    quantity: num(row.quantity),
    amountEur: num(row.amountEur) ?? 0,
    currency: row.currency ?? null,
    fxRate: num(row.fxRate),
    fee: num(row.fee),
    feeBase: num(row.feeBase),
    tax: num(row.tax),
    taxBase: num(row.taxBase),
  }));
}

/**
 * Wealth nights, Finanzwerte flows and index closes. The page replays each
 * index, line and window on the client, so switching does not reload.
 */
export async function getBenchmarkReportData(
  userId: string,
  personFilter: HouseholdPersonFilter,
): Promise<BenchmarkReportData> {
  const profile = await getCaptainProfile(userId);
  if (profile.baseCurrency !== BENCHMARK_CURRENCY) {
    return { kind: "currency", baseCurrency: profile.baseCurrency };
  }
  const today = calendarDayYmdInTimeZone(
    profile.timezone?.trim() || DEFAULT_CAPTAIN_TIMEZONE,
  );

  const [bars, wealth, logbook] = await Promise.all([
    loadBenchmarkBars(),
    loadBenchmarkWealth(userId, personFilter),
    loadBenchmarkLogbook(userId, personFilter),
  ]);
  scheduleBenchmarkHistoryRefresh(bars, today);

  // Only flows the window can reach travel to the client.
  const firstNight = wealth[0]?.date ?? "";
  const { flows, unvaluedDates } = buildBenchmarkFlows(logbook);
  return {
    kind: "ready",
    wealth,
    flows: flows.filter((flow) => flow.date > firstNight),
    unvaluedDates: unvaluedDates.filter((date) => date > firstNight),
    bars: Object.fromEntries(
      BENCHMARK_INDEXES.map((index) => [
        index.id,
        normalizeBenchmarkBars(bars[index.id]),
      ]),
    ) as Record<BenchmarkIndexId, BenchmarkBar[]>,
    today,
  };
}
