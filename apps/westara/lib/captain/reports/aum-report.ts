import "server-only";

import { and, asc, eq } from "drizzle-orm";
import { getNetWorthFleetRows } from "@/lib/captain/budget/budget-cash-fx-networth";
import { hasFleetData } from "@/lib/captain/fleet/fleet-state";
import {
  calculatePortfolioSummary,
  fleetRowsToHoldingInputs,
} from "@/lib/captain/portfolio/calculations";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  buildLivePortfolioSnapshot,
  buildYearEndAumRows,
  buildYearEndAumSummary,
  buildYearEndChartSeries,
  emptyLivePortfolioSnapshot,
  type LivePortfolioSnapshot,
  type YearEndAumEntry,
  type YearEndAumRow,
  type YearEndAumSummary,
  type YearEndChartPoint,
} from "@/lib/captain/reports/aum-report-shared";
import { yearEndAum } from "@/lib/db/domain-schema";
import {
  assertLedgerWriteUserId,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export type YearEndAumReport = {
  rows: YearEndAumRow[];
  summary: YearEndAumSummary;
  chartSeries: YearEndChartPoint[];
  latestYear: number | null;
  snapshotYear: number;
};

export async function getLivePortfolioSnapshot(
  userId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<LivePortfolioSnapshot> {
  const asOfDate = new Date().toISOString().slice(0, 10);
  if (!(await hasFleetData(userId, personFilter))) {
    return emptyLivePortfolioSnapshot(asOfDate);
  }

  const [profile, rows] = await Promise.all([
    getCaptainProfile(userId),
    getNetWorthFleetRows(userId, personFilter),
  ]);
  const summary = await calculatePortfolioSummary(
    fleetRowsToHoldingInputs(rows),
    profile.baseCurrency,
  );

  const enrichedById = new Map(
    summary.enrichedHoldings.map((holding) => [
      holding.id ?? holding.symbol,
      holding,
    ]),
  );

  return buildLivePortfolioSnapshot({
    asOfDate,
    baseCurrency: profile.baseCurrency,
    totalMarketValueBase: summary.totalMarketValueBase,
    holdings: rows.map((row) => {
      const enriched = enrichedById.get(row.id) ?? enrichedById.get(row.symbol);
      const fxMissing = enriched?.fxMissing === true;
      return {
        symbol: row.symbol,
        assetClass: row.assetClass,
        accountType: row.accountType,
        currency: row.currency,
        marketValueBase: fxMissing
          ? null
          : (enriched?.marketValueBase ?? row.marketValue),
        marketValue: row.marketValue,
        costBasis: row.costBasis,
        costBasisBase: fxMissing
          ? null
          : (enriched?.costBasisBase ?? row.costBasisBase ?? null),
        fxRate: fxMissing ? null : (enriched?.fxRate ?? null),
        fxMissing,
      };
    }),
  });
}

export async function getYearEndAumReport(
  userId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<YearEndAumReport> {
  const snapshotYear = new Date().getFullYear();
  const scope = await resolveHouseholdLedgerScope(userId, personFilter);
  if (scope.filterUserIds.length === 0) {
    return {
      rows: [],
      summary: buildYearEndAumSummary([]),
      chartSeries: [],
      latestYear: null,
      snapshotYear,
    };
  }

  return withHouseholdLedgerDb(scope, async (db) => {
    const confirmed = await db
      .select({
        year: yearEndAum.year,
        asOfDate: yearEndAum.asOfDate,
        totalAum: yearEndAum.totalAum,
        stocksEur: yearEndAum.stocksEur,
        btcEur: yearEndAum.btcEur,
        cashEur: yearEndAum.cashEur,
        taxRefundEur: yearEndAum.taxRefundEur,
        btcWeightPct: yearEndAum.btcWeightPct,
        notes: yearEndAum.notes,
        confirmedAt: yearEndAum.confirmedAt,
        updatedAt: yearEndAum.updatedAt,
      })
      .from(yearEndAum)
      .where(ledgerUserIdPredicate(yearEndAum.userId, scope.filterUserIds))
      .orderBy(asc(yearEndAum.year));

    const entries: YearEndAumEntry[] = confirmed.map((row) => ({
      year: row.year,
      asOfDate: String(row.asOfDate),
      totalAum: num(row.totalAum) ?? 0,
      stocksEur: num(row.stocksEur),
      btcEur: num(row.btcEur),
      cashEur: num(row.cashEur),
      taxRefundEur: num(row.taxRefundEur),
      btcWeightPct: num(row.btcWeightPct),
      notes: row.notes,
      confirmedAt: row.confirmedAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    }));

    const rows = buildYearEndAumRows(entries);
    const summary = buildYearEndAumSummary(rows);
    const chartSeries = buildYearEndChartSeries(rows);

    return {
      rows,
      summary,
      chartSeries,
      latestYear: rows[0]?.year ?? null,
      snapshotYear,
    };
  });
}

export async function upsertYearEndAumEntry(
  actorUserId: string,
  input: {
    year: number;
    asOfDate: string;
    totalAum: number;
    stocksEur?: number | null;
    btcEur?: number | null;
    cashEur?: number | null;
    taxRefundEur?: number | null;
    btcWeightPct?: number | null;
    notes?: string | null;
  },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<YearEndAumEntry> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  return withHouseholdLedgerDb(scope, async (db) => {
    const now = new Date();
    const [row] = await db
      .insert(yearEndAum)
      .values({
        userId,
        year: input.year,
        asOfDate: input.asOfDate,
        totalAum: String(input.totalAum),
        stocksEur: input.stocksEur != null ? String(input.stocksEur) : null,
        btcEur: input.btcEur != null ? String(input.btcEur) : null,
        cashEur: input.cashEur != null ? String(input.cashEur) : null,
        taxRefundEur:
          input.taxRefundEur != null ? String(input.taxRefundEur) : null,
        btcWeightPct:
          input.btcWeightPct != null ? String(input.btcWeightPct) : null,
        notes: input.notes ?? null,
        confirmedAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [yearEndAum.userId, yearEndAum.year],
        set: {
          asOfDate: input.asOfDate,
          totalAum: String(input.totalAum),
          stocksEur: input.stocksEur != null ? String(input.stocksEur) : null,
          btcEur: input.btcEur != null ? String(input.btcEur) : null,
          cashEur: input.cashEur != null ? String(input.cashEur) : null,
          taxRefundEur:
            input.taxRefundEur != null ? String(input.taxRefundEur) : null,
          btcWeightPct:
            input.btcWeightPct != null ? String(input.btcWeightPct) : null,
          notes: input.notes ?? null,
          confirmedAt: now,
          updatedAt: now,
        },
      })
      .returning({
        year: yearEndAum.year,
        asOfDate: yearEndAum.asOfDate,
        totalAum: yearEndAum.totalAum,
        stocksEur: yearEndAum.stocksEur,
        btcEur: yearEndAum.btcEur,
        cashEur: yearEndAum.cashEur,
        taxRefundEur: yearEndAum.taxRefundEur,
        btcWeightPct: yearEndAum.btcWeightPct,
        notes: yearEndAum.notes,
        confirmedAt: yearEndAum.confirmedAt,
        updatedAt: yearEndAum.updatedAt,
      });

    return {
      year: row.year,
      asOfDate: String(row.asOfDate),
      totalAum: num(row.totalAum) ?? 0,
      stocksEur: num(row.stocksEur),
      btcEur: num(row.btcEur),
      cashEur: num(row.cashEur),
      taxRefundEur: num(row.taxRefundEur),
      btcWeightPct: num(row.btcWeightPct),
      notes: row.notes,
      confirmedAt: row.confirmedAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

export async function deleteYearEndAumEntry(
  actorUserId: string,
  year: number,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<boolean> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  return withHouseholdLedgerDb(scope, async (db) => {
    const deleted = await db
      .delete(yearEndAum)
      .where(and(eq(yearEndAum.userId, userId), eq(yearEndAum.year, year)))
      .returning({ year: yearEndAum.year });
    return deleted.length > 0;
  });
}
