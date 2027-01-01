import "server-only";

import { loadCostBasisMethods } from "@/lib/captain/ledger/cost-basis-method";
import { normalizeCostBasisMethod } from "@/lib/captain/ledger/cost-basis-method-shared";
import { loadPositionEventGroupsFromDbForUserIds } from "@/lib/captain/reports/logbook-position-events";
import {
  computeRealizedSlicesFromEvents,
  type RealizedSellSlice,
  summarizeRealizedSlices,
} from "@/lib/captain/reports/realized-from-logbook-shared";
import type {
  RealizedReportTotals,
  RealizedYearSummary,
} from "@/lib/captain/reports/realized-report-shared";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

function ytdYearBerlin(): number {
  return Number(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Berlin",
      year: "numeric",
    }).format(new Date()),
  );
}

function yearFromSellDate(sellDate: string): number {
  return Number(sellDate.slice(0, 4));
}

async function getRealizedSellSlices(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ slices: RealizedSellSlice[]; netBySymbol: Map<string, number> }> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const netBySymbol = new Map<string, number>();
  if (scope.filterUserIds.length === 0) return { slices: [], netBySymbol };
  const slices = await withHouseholdLedgerDb(scope, async (db) => {
    const [{ groups }, methods] = await Promise.all([
      loadPositionEventGroupsFromDbForUserIds(db, scope.filterUserIds, {
        includeStockSplits: true,
      }),
      loadCostBasisMethods(db, scope.filterUserIds),
    ]);
    const out: RealizedSellSlice[] = [];
    for (const group of groups) {
      const method =
        methods.get(group.userId) ?? normalizeCostBasisMethod(undefined);
      const groupSlices = computeRealizedSlicesFromEvents(group.events, method);
      out.push(...groupSlices);
      if (groupSlices.length === 0) continue;
      const net = groupSlices.reduce(
        (sum, slice) => sum + slice.netRealizedPnl,
        netBySymbol.get(group.symbol) ?? 0,
      );
      netBySymbol.set(group.symbol, net);
    }
    return out;
  });
  return {
    slices: slices.sort((a, b) => b.sellDate.localeCompare(a.sellDate)),
    netBySymbol,
  };
}

export function buildRealizedYearSummaries(
  slices: RealizedSellSlice[],
): RealizedYearSummary[] {
  const byYear = new Map<number, RealizedSellSlice[]>();

  for (const slice of slices) {
    const year = yearFromSellDate(slice.sellDate);
    const list = byYear.get(year) ?? [];
    list.push(slice);
    byYear.set(year, list);
  }

  return [...byYear.entries()]
    .sort(([a], [b]) => b - a)
    .map(([year, yearSlices]) => {
      const totals = summarizeRealizedSlices(yearSlices);
      return {
        year,
        count: totals.count,
        totalGrossPnl: totals.totalGrossPnl,
        totalNetPnl: totals.totalNetPnl,
        grossPct: totals.grossPct,
        netPct: totals.netPct,
        winners: totals.winners,
        losers: totals.losers,
        avgHoldingDays: totals.avgHoldingDays,
      };
    });
}

export async function getRealizedReportData(
  userId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{
  years: RealizedYearSummary[];
  totals: RealizedReportTotals;
  /** Net result per symbol over all years, for a report of a single year. */
  bySymbol: { symbol: string; net: number }[];
}> {
  const { slices, netBySymbol } = await getRealizedSellSlices(
    userId,
    personFilter,
  );
  const years = buildRealizedYearSummaries(slices);
  const allTotals = summarizeRealizedSlices(slices);
  const ytdYear = ytdYearBerlin();
  const ytdSlices = slices.filter(
    (slice) => yearFromSellDate(slice.sellDate) === ytdYear,
  );
  const ytdTotals = summarizeRealizedSlices(ytdSlices);

  return {
    years,
    bySymbol: [...netBySymbol].map(([symbol, net]) => ({ symbol, net })),
    totals: {
      allTimeGrossPnl: allTotals.totalGrossPnl,
      allTimeNetPnl: allTotals.totalNetPnl,
      allTimeGrossPct: allTotals.grossPct,
      allTimeNetPct: allTotals.netPct,
      ytdYear,
      ytdGrossPnl: ytdTotals.totalGrossPnl,
      ytdNetPnl: ytdTotals.totalNetPnl,
      ytdGrossPct: ytdTotals.grossPct,
      ytdNetPct: ytdTotals.netPct,
      yearCount: years.length,
      sellCount: allTotals.count,
    },
  };
}
