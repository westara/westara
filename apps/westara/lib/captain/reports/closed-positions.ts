import "server-only";

import { createHash } from "node:crypto";

import { loadCostBasisMethods } from "@/lib/captain/ledger/cost-basis-method";
import { normalizeCostBasisMethod } from "@/lib/captain/ledger/cost-basis-method-shared";
import { computeClosedRoundsFromEvents } from "@/lib/captain/reports/closed-positions-from-logbook-shared";
import {
  type ClosedPositionRow,
  selectClosedRowsForPage,
} from "@/lib/captain/reports/closed-positions-shared";
import { loadPositionEventGroupsFromDbForUserIds } from "@/lib/captain/reports/logbook-position-events";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type { ClosedPositionRow } from "@/lib/captain/reports/closed-positions-shared";
export {
  CLOSED_PAGE_MAX_ROWS,
  selectClosedRowsForPage,
} from "@/lib/captain/reports/closed-positions-shared";

export type ClosedPositionTotals = {
  count: number;
  totalRealizedPnl: number;
  totalNetPnl: number;
  totalDividendsNet: number;
  totalFees: number;
  totalTradeTax: number;
  winners: number;
  losers: number;
  avgHoldingDays: number | null;
  /** Sum of round cost basis (portfolio base) for % math. */
  totalCostBasis: number;
  /** Gross realized ÷ cost basis; null when cost unknown. */
  totalRealizedPct: number | null;
};

function ytdStartBerlin(): string {
  const year = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
    year: "numeric",
  }).format(new Date());
  return `${year}-01-01`;
}

function stableClosedId(
  accountId: string,
  symbol: string,
  closeDate: string,
  roundIndex: number,
): string {
  const payload = `closed:${accountId}:${symbol}:${closeDate}:${roundIndex}`;
  return createHash("sha256").update(payload).digest("hex").slice(0, 32);
}

function resolveName(
  symbol: string,
  instrumentNames: Map<string, string>,
  latestTxName: string | null,
): string | null {
  const instrument = instrumentNames.get(symbol.toUpperCase())?.trim();
  if (instrument) return instrument;
  const fromTx = latestTxName?.trim();
  return fromTx || null;
}

function mapRoundToRow(
  round: ReturnType<typeof computeClosedRoundsFromEvents>[number],
  meta: {
    accountId: string;
    symbol: string;
    accountName: string;
    accountColor: string | null;
    accountType?: string | null;
    name: string | null;
  },
): ClosedPositionRow {
  return {
    id: stableClosedId(
      meta.accountId,
      meta.symbol,
      round.closeDate,
      round.roundIndex,
    ),
    symbol: meta.symbol,
    name: meta.name,
    accountId: meta.accountId,
    accountName: meta.accountName,
    accountColor: meta.accountColor,
    accountType: meta.accountType,
    quantity: round.sharesTotal,
    sharesTotal: round.sharesTotal,
    openDate: round.openDate,
    closeDate: round.closeDate,
    openPrice: round.avgCostPerShare,
    closePrice: round.avgSellPricePerShare,
    avgCostPerShare: round.avgCostPerShare,
    avgSellPricePerShare: round.avgSellPricePerShare,
    pnlPerShare: round.pnlPerShare,
    costBasis: round.costBasisEur,
    feesTotal: round.feesTotal,
    tradeTaxTotal: round.tradeTaxTotal,
    proceeds: round.grossProceedsEur,
    realizedPnl: round.grossPnlEur,
    realizedPct: round.grossPnlPct,
    netPnlEur: round.netPnlEur,
    dividendsNetEur: round.dividendsNetEur,
    dividendTaxTotal: round.dividendTaxTotal,
    dividendYieldPct: round.dividendYieldPct,
    holdingDays: round.holdingDays,
    notes: null,
  };
}

export async function getClosedPositionRows(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<ClosedPositionRow[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  const rows = await withHouseholdLedgerDb(scope, async (db) => {
    const [{ groups, instrumentNames }, methods] = await Promise.all([
      loadPositionEventGroupsFromDbForUserIds(db, scope.filterUserIds, {
        includeDividends: true,
        includeStockSplits: true,
      }),
      loadCostBasisMethods(db, scope.filterUserIds),
    ]);
    const out: ClosedPositionRow[] = [];
    for (const group of groups) {
      const method =
        methods.get(group.userId) ?? normalizeCostBasisMethod(undefined);
      const rounds = computeClosedRoundsFromEvents(group.events, method);
      const name = resolveName(
        group.symbol,
        instrumentNames,
        group.latestTxName,
      );
      for (const round of rounds) {
        out.push(
          mapRoundToRow(round, {
            accountId: group.accountId,
            symbol: group.symbol,
            accountName: group.accountName,
            accountColor: group.accountColor,
            accountType: group.accountType,
            name,
          }),
        );
      }
    }
    return out;
  });
  return rows.sort((a, b) => b.closeDate.localeCompare(a.closeDate));
}

export function computeClosedTotals(
  rows: ClosedPositionRow[],
): ClosedPositionTotals {
  let totalRealizedPnl = 0;
  let totalNetPnl = 0;
  let totalDividendsNet = 0;
  let totalFees = 0;
  let totalTradeTax = 0;
  let totalCostBasis = 0;
  let winners = 0;
  let losers = 0;
  let holdingSum = 0;
  let holdingCount = 0;

  for (const row of rows) {
    if (row.realizedPnl != null) {
      totalRealizedPnl += row.realizedPnl;
      if (row.realizedPnl > 0) winners += 1;
      else if (row.realizedPnl < 0) losers += 1;
    }
    if (row.costBasis != null && Number.isFinite(row.costBasis)) {
      totalCostBasis += row.costBasis;
    }
    totalNetPnl += row.netPnlEur;
    totalDividendsNet += row.dividendsNetEur;
    totalFees += row.feesTotal;
    totalTradeTax += row.tradeTaxTotal;
    if (row.holdingDays != null) {
      holdingSum += row.holdingDays;
      holdingCount += 1;
    }
  }

  return {
    count: rows.length,
    totalRealizedPnl,
    totalNetPnl,
    totalDividendsNet,
    totalFees,
    totalTradeTax,
    winners,
    losers,
    avgHoldingDays:
      holdingCount > 0 ? Math.round(holdingSum / holdingCount) : null,
    totalCostBasis,
    totalRealizedPct:
      totalCostBasis > 0 ? (totalRealizedPnl / totalCostBasis) * 100 : null,
  };
}

export function filterYtdClosed(
  rows: ClosedPositionRow[],
): ClosedPositionRow[] {
  const start = ytdStartBerlin();
  return rows.filter((r) => r.closeDate >= start);
}

export function closedPositionYears(rows: ClosedPositionRow[]): number[] {
  const years = new Set<number>();
  for (const row of rows) {
    years.add(Number(row.closeDate.slice(0, 4)));
  }
  return [...years].sort((a, b) => b - a);
}

export function closedPositionAccounts(rows: ClosedPositionRow[]) {
  const byId = new Map<
    string,
    {
      id: string;
      name: string;
      color: string | null;
      accountType?: string | null;
      count: number;
    }
  >();
  for (const row of rows) {
    const existing = byId.get(row.accountId);
    if (existing) {
      existing.count += 1;
    } else {
      byId.set(row.accountId, {
        id: row.accountId,
        name: row.accountName,
        color: row.accountColor,
        accountType: row.accountType,
        count: 1,
      });
    }
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function getClosedPositionsPageData(
  userId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
) {
  const allRows = await getClosedPositionRows(userId, personFilter);
  const ytdRows = filterYtdClosed(allRows);
  const ytdYear = Number(ytdStartBerlin().slice(0, 4));
  const page = selectClosedRowsForPage(allRows);
  // Year/account chips must match the shipped table rows. Full-history chips
  // with a capped payload leave users on empty year filters (silent data loss).
  const filterRows = page.rows;
  return {
    rows: page.rows,
    rowsTruncated: page.truncated,
    rowsTotal: page.total,
    // KPIs stay full-history so hero totals stay correct when table is capped.
    totals: computeClosedTotals(allRows),
    ytdTotals: computeClosedTotals(ytdRows),
    ytdYear,
    years: closedPositionYears(filterRows),
    accounts: closedPositionAccounts(filterRows),
  };
}

/**
 * Lean YTD closed P&L for Bridge KPI subline (same numbers as Closed report hero).
 * Prefer over full page data when only the summary is needed.
 */
export async function getClosedYtdPnlSummary(userId: string): Promise<{
  year: number;
  totalRealizedPnl: number;
  totalRealizedPct: number | null;
  count: number;
}> {
  const allRows = await getClosedPositionRows(userId);
  const ytdRows = filterYtdClosed(allRows);
  const totals = computeClosedTotals(ytdRows);
  return {
    year: Number(ytdStartBerlin().slice(0, 4)),
    totalRealizedPnl: totals.totalRealizedPnl,
    totalRealizedPct: totals.totalRealizedPct,
    count: totals.count,
  };
}
