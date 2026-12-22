import "server-only";

import { and, asc, desc, gte, inArray, lt } from "drizzle-orm";
import {
  computeMonthStockEconomicPnl,
  nextMonthStartIso,
} from "@/lib/captain/bridge/bridge-month-stock-pnl-shared";
import {
  buildMonthWealthChange,
  detectMonthWealthCoverage,
  estimatePositionMonthPnl,
  type MonthWealthChange,
  type MonthWealthLotCitation,
  type MonthWealthLotKind,
  type MonthWealthPositionInput,
  monthStartIso,
  monthWealthCoverageWindow,
  monthWealthHasMaterialTradesBetween,
  pickMonthWealthLotCitations,
} from "@/lib/captain/bridge/bridge-month-wealth-shared";
import { previousBudgetPeriod } from "@/lib/captain/bridge/bridge-monthly-recap-shared";
import {
  type BridgeRealizedKpi,
  EMPTY_BRIDGE_REALIZED_KPI,
  realizedKpiFromOwnerGroups,
} from "@/lib/captain/bridge/bridge-realized-kpi-shared";
import {
  BRIDGE_DAY_DRIVER_MIN_ABS,
  BRIDGE_DAY_DRIVER_MIN_AUM_SHARE,
  isBridgeCashHolding,
} from "@/lib/captain/bridge/bridge-shared";
import { getCrossMonthValuta } from "@/lib/captain/bridge/pending-settlement";
import { addIsoUtcDays } from "@/lib/captain/bridge/pending-settlement-shared";
import { getBudgetRows } from "@/lib/captain/budget";
import {
  filterBudgetByYearMonth,
  summarizeMonthCashFlow,
} from "@/lib/captain/budget/budget-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { loadCostBasisMethods } from "@/lib/captain/ledger/cost-basis-method";
import {
  type PriceInstrumentRef,
  priceFeedCacheKey,
  resolveHoldingPriceCache,
  uniquePriceHistoryLookupSymbols,
} from "@/lib/captain/pricing/price-lookup-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  calendarPeriodInTimeZone,
  DEFAULT_CAPTAIN_TIMEZONE,
} from "@/lib/captain/profile/timezone-shared";
import { parseAumSnapshotBreakdown } from "@/lib/captain/reports/aum-snapshot-breakdown-shared";
import {
  loadPositionEventGroupsFromDbForUserIds,
  type PositionEventGroup,
} from "@/lib/captain/reports/logbook-position-events";
import { withServiceDb } from "@/lib/db";
import { aumSnapshots, priceHistory } from "@/lib/db/domain-schema";
import {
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

type PriorAumSnap = {
  totalAum: number;
  cashAum: number | null;
  investedAum: number | null;
  snapshotDate: string | null;
};

function snapDay(value: unknown): string | null {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  const day = String(value ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

async function loadAumSnap(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
  query: {
    before?: string;
    onOrAfter?: string;
    beforeExclusive?: string;
  },
): Promise<PriorAumSnap | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  return withHouseholdLedgerDb(scope, async (db) => {
    const where = [
      ledgerUserIdPredicate(aumSnapshots.userId, scope.filterUserIds),
    ];
    if (query.before) {
      where.push(lt(aumSnapshots.snapshotDate, query.before));
    }
    if (query.onOrAfter) {
      where.push(gte(aumSnapshots.snapshotDate, query.onOrAfter));
    }
    if (query.beforeExclusive) {
      where.push(lt(aumSnapshots.snapshotDate, query.beforeExclusive));
    }
    const rows = await db
      .selectDistinctOn([aumSnapshots.userId], {
        userId: aumSnapshots.userId,
        totalAum: aumSnapshots.totalAum,
        breakdown: aumSnapshots.breakdown,
        snapshotDate: aumSnapshots.snapshotDate,
      })
      .from(aumSnapshots)
      .where(and(...where))
      .orderBy(
        aumSnapshots.userId,
        query.onOrAfter
          ? asc(aumSnapshots.snapshotDate)
          : desc(aumSnapshots.snapshotDate),
      );

    let totalAum = 0;
    let cashAum = 0;
    let investedAum = 0;
    let cashKnown = true;
    let investedKnown = true;
    const dates = new Set<string>();
    let any = false;
    for (const row of rows) {
      const total = num(row.totalAum);
      if (total == null) continue;
      any = true;
      totalAum += total;
      const breakdown = parseAumSnapshotBreakdown(row.breakdown);
      if (breakdown?.cashAum == null) cashKnown = false;
      else cashAum += breakdown.cashAum;
      if (breakdown?.investedAum == null) investedKnown = false;
      else investedAum += breakdown.investedAum;
      const day = snapDay(row.snapshotDate);
      if (day) dates.add(day);
    }
    return any
      ? {
          totalAum,
          cashAum: cashKnown ? cashAum : null,
          investedAum: investedKnown ? investedAum : null,
          snapshotDate: dates.size === 1 ? [...dates][0] : null,
        }
      : null;
  });
}

async function priorAumBeforeLedger(
  actorUserId: string,
  monthStart: string,
  personFilter: HouseholdPersonFilter,
): Promise<PriorAumSnap | null> {
  return loadAumSnap(actorUserId, personFilter, { before: monthStart });
}

async function firstAumOnOrAfter(
  actorUserId: string,
  monthStart: string,
  nextMonthStart: string,
  personFilter: HouseholdPersonFilter,
): Promise<PriorAumSnap | null> {
  return loadAumSnap(actorUserId, personFilter, {
    onOrAfter: monthStart,
    beforeExclusive: nextMonthStart,
  });
}

async function loadMonthWealthEventGroups(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
): Promise<{ groups: PositionEventGroup[] }> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return { groups: [] };
  return withHouseholdLedgerDb(scope, (db) =>
    loadPositionEventGroupsFromDbForUserIds(db, scope.filterUserIds, {
      includeStockSplits: true,
    }),
  );
}

async function monthStartCloses(
  refs: PriceInstrumentRef[],
  beforeDate: string,
): Promise<Map<string, number>> {
  const lookupSymbols = uniquePriceHistoryLookupSymbols(refs);
  if (!lookupSymbols.length) return new Map();

  return withServiceDb(async (db) => {
    const history = await db
      .select({
        symbol: priceHistory.symbol,
        assetClass: priceHistory.assetClass,
        close: priceHistory.close,
      })
      .from(priceHistory)
      .where(
        and(
          inArray(priceHistory.symbol, lookupSymbols),
          lt(priceHistory.priceDate, beforeDate),
        ),
      )
      .orderBy(
        priceHistory.symbol,
        priceHistory.assetClass,
        desc(priceHistory.priceDate),
      );

    const result = new Map<string, number>();
    for (const row of history) {
      const key = priceFeedCacheKey(row.symbol, String(row.assetClass));
      if (result.has(key)) continue;
      const close = num(row.close);
      if (close != null && close > 0) result.set(key, close);
    }
    return result;
  });
}

function positionStartPrice(
  row: Pick<FleetRow, "symbol" | "assetClass" | "pricingTicker">,
  closes: Map<string, number>,
): number | null {
  const listing = {
    assetClass: row.assetClass,
    pricingTicker: row.pricingTicker,
  };
  return (
    resolveHoldingPriceCache(
      closes,
      {
        symbol: row.symbol,
        assetClass: row.assetClass,
        pricingTicker: row.pricingTicker,
      },
      listing,
    ) ?? null
  );
}

export type BridgeMonthWealthInput = {
  totalAum: number;
  /** Current cash AUM (treasury cash bucket). */
  cashAum?: number | null;
  rows: FleetRow[];
  personFilter?: HouseholdPersonFilter;
};

/**
 * Live month + prior closed month for the Übersicht This · Last toggle.
 */
export async function computeBridgeMonthWealthPair(
  userId: string,
  input: BridgeMonthWealthInput,
): Promise<{
  monthChange: MonthWealthChange | null;
  previousMonthChange: MonthWealthChange | null;
  realized: BridgeRealizedKpi;
}> {
  const profile = await getCaptainProfile(userId);
  const timeZone = profile.timezone?.trim() || DEFAULT_CAPTAIN_TIMEZONE;
  const current = calendarPeriodInTimeZone(timeZone);
  const previous = previousBudgetPeriod(current.year, current.month);
  const personFilter = input.personFilter ?? { kind: "all" };
  const scope = await resolveHouseholdLedgerScope(userId, personFilter);

  let positionGroups: PositionEventGroup[] = [];
  let realized: BridgeRealizedKpi = EMPTY_BRIDGE_REALIZED_KPI;
  if (scope.filterUserIds.length > 0) {
    const loaded = await withHouseholdLedgerDb(scope, async (db) => {
      const [events, methods] = await Promise.all([
        loadPositionEventGroupsFromDbForUserIds(db, scope.filterUserIds, {
          includeStockSplits: true,
        }),
        loadCostBasisMethods(db, scope.filterUserIds),
      ]);
      return { groups: events.groups, methods };
    });
    positionGroups = loaded.groups;
    try {
      realized = realizedKpiFromOwnerGroups(loaded.groups, loaded.methods);
    } catch {
      realized = EMPTY_BRIDGE_REALIZED_KPI;
    }
  }

  const [monthChange, previousMonthChange] = await Promise.all([
    computeBridgeMonthWealthChange(userId, {
      ...input,
      personFilter,
      period: current,
      positionGroups,
    }),
    computeBridgeMonthWealthChange(userId, {
      ...input,
      personFilter,
      period: previous,
      closed: true,
      positionGroups,
    }),
  ]);
  return { monthChange, previousMonthChange, realized };
}

/**
 * Month wealth identity for Übersicht. Investment is mark-to-market vs
 * month-start closes; income/spend from Actuals; residual closes the gap.
 * `closed` uses month-end snapshots and marks (Vormonat), not live AUM.
 */
export async function computeBridgeMonthWealthChange(
  userId: string,
  input: BridgeMonthWealthInput & {
    period?: { year: number; month: number };
    closed?: boolean;
    /** Preloaded All/Me groups — skip a second event stream. */
    positionGroups?: PositionEventGroup[];
  },
): Promise<MonthWealthChange | null> {
  const profile = await getCaptainProfile(userId);
  const timeZone = profile.timezone?.trim() || DEFAULT_CAPTAIN_TIMEZONE;
  const { year, month } = input.period ?? calendarPeriodInTimeZone(timeZone);
  const monthStart = monthStartIso(year, month);
  const nextMonthStart = nextMonthStartIso(year, month);
  const closed = input.closed === true;

  const tradable = input.rows.filter(
    (row) =>
      (row.marketValue ?? 0) > 0 &&
      (row.lastPrice ?? 0) > 0 &&
      !isBridgeCashHolding(row),
  );

  const personFilter = input.personFilter ?? { kind: "all" };
  const [priorAum, endAum, firstInMonth, budgetRows, groupsResult, valuta] =
    await Promise.all([
      priorAumBeforeLedger(userId, monthStart, personFilter),
      closed
        ? priorAumBeforeLedger(userId, nextMonthStart, personFilter)
        : Promise.resolve(null),
      firstAumOnOrAfter(userId, monthStart, nextMonthStart, personFilter),
      getBudgetRows(userId, personFilter),
      input.positionGroups
        ? Promise.resolve({ groups: input.positionGroups })
        : loadMonthWealthEventGroups(userId, personFilter),
      getCrossMonthValuta(userId, {
        monthStart,
        nextMonthStart,
        closed,
        personFilter,
      }),
    ]);
  if (closed && !endAum) return null;

  const refs = monthStartRefs(tradable, groupsResult.groups, input.rows);
  const inMonthLots = collectInMonthLotCitations(
    groupsResult.groups,
    monthStart,
    nextMonthStart,
  );
  const hasMaterialTradesBetween = monthWealthHasMaterialTradesBetween(
    inMonthLots.trades,
    priorAum?.snapshotDate ?? "",
    firstInMonth?.snapshotDate ?? "",
  );
  const coverageWindow = monthWealthCoverageWindow({
    priorDate: priorAum?.snapshotDate ?? "",
    priorAum: priorAum?.totalAum ?? 0,
    firstDate: firstInMonth?.snapshotDate ?? "",
    firstAum: firstInMonth?.totalAum ?? 0,
    monthStart,
    hasMaterialTradesBetween,
  });
  const overnightEnd = coverageWindow
    ? addIsoUtcDays(coverageWindow.firstDate, 1)
    : null;
  const [startCloses, endCloses, overnightCloses] = await Promise.all([
    monthStartCloses(refs, monthStart),
    closed ? monthStartCloses(refs, nextMonthStart) : Promise.resolve(null),
    overnightEnd ? monthStartCloses(refs, overnightEnd) : Promise.resolve(null),
  ]);

  const cashFlow = summarizeMonthCashFlow(
    filterBudgetByYearMonth(budgetRows, year, month),
  );

  const netWorth = closed ? (endAum?.totalAum ?? 0) : input.totalAum;
  const cashAum = closed ? (endAum?.cashAum ?? null) : (input.cashAum ?? null);

  const positions: MonthWealthPositionInput[] = tradable.map((row) => {
    const startPrice = positionStartPrice(row, startCloses);
    const lastPrice = closed
      ? (positionStartPrice(row, endCloses ?? startCloses) ??
        row.lastPrice ??
        0)
      : (row.lastPrice ?? 0);
    const marketValue = closed
      ? markedMarketValue(row, lastPrice)
      : (row.marketValue ?? 0);
    return {
      symbol: row.symbol,
      marketValue,
      lastPrice,
      startPrice,
    };
  });

  const lotPnl = lotEconomicMonthPnl({
    groups: groupsResult.groups,
    rows: input.rows,
    tradable,
    startCloses,
    endCloses,
    monthStart,
    nextMonthStart,
    netWorth,
  });
  const overnightHoldingsMtm =
    coverageWindow && overnightEnd && overnightCloses
      ? lotEconomicMonthPnl({
          groups: groupsResult.groups,
          rows: input.rows,
          tradable,
          startCloses,
          endCloses: mergePriceCloses(overnightCloses, startCloses),
          monthStart,
          nextMonthStart: overnightEnd,
          netWorth,
        }).investmentPnl
      : 0;
  const coverage = detectMonthWealthCoverage({
    priorDate: priorAum?.snapshotDate ?? "",
    priorAum: priorAum?.totalAum ?? 0,
    firstDate: firstInMonth?.snapshotDate ?? "",
    firstAum: firstInMonth?.totalAum ?? 0,
    monthStart,
    hasMaterialTradesBetween,
    netWorth,
    overnightHoldingsMtm,
    priorCashAum: priorAum?.cashAum,
    firstCashAum: firstInMonth?.cashAum,
    priorInvestedAum: priorAum?.investedAum,
    firstInvestedAum: firstInMonth?.investedAum,
  });

  const monthDelta =
    priorAum != null && priorAum.totalAum > 0
      ? netWorth - priorAum.totalAum
      : lotPnl.investmentPnl +
        cashFlow.incomeActual -
        cashFlow.expenseActual +
        valuta.amount +
        (coverage?.amount ?? 0);

  return buildMonthWealthChange({
    year,
    month,
    netWorth,
    monthDelta,
    income: cashFlow.incomeActual,
    expense: cashFlow.expenseActual,
    valuta: valuta.amount,
    valutaTrades: valuta.trades,
    coverage: coverage?.amount ?? 0,
    coverageFrom: coverage?.from ?? null,
    coverageTo: coverage?.to ?? null,
    residualLots: inMonthLots.lots,
    lotNotional: inMonthLots.notional,
    snapshotStartDate: priorAum?.snapshotDate ?? null,
    snapshotStartAum: priorAum?.totalAum ?? null,
    snapshotEndDate: closed ? (endAum?.snapshotDate ?? null) : null,
    snapshotEndAum: closed ? (endAum?.totalAum ?? netWorth) : netWorth,
    positions,
    cashAum,
    priorCashAum: priorAum?.cashAum ?? null,
    investmentPnl: lotPnl.investmentPnl,
    investmentRealizedPnl: lotPnl.investmentRealizedPnl,
    investmentDrivers: lotPnl.investmentDrivers,
  });
}

function collectInMonthLotCitations(
  groups: PositionEventGroup[],
  monthStart: string,
  nextMonthStart: string,
): {
  lots: MonthWealthLotCitation[];
  notional: number;
  trades: Array<{ date: string; type: string; amount: number }>;
} {
  const lots: MonthWealthLotCitation[] = [];
  const trades: Array<{ date: string; type: string; amount: number }> = [];
  let notional = 0;
  for (const group of groups) {
    const symbol = group.symbol.trim().toUpperCase();
    if (!symbol) continue;
    for (const event of group.events) {
      const date = String(event.transactionDate).slice(0, 10);
      const amount = Number(event.amountEur);
      if (!Number.isFinite(amount)) continue;
      const type = event.transactionType;
      trades.push({ date, type, amount });
      if (date < monthStart || date >= nextMonthStart) continue;
      let kind: MonthWealthLotKind | null = null;
      if (type === "buy") kind = "buy";
      else if (type === "sell") kind = "sell";
      else if (type === "opening_balance") kind = "opening";
      if (!kind) continue;
      lots.push({ symbol, date, amount, kind });
      if (kind === "buy" || kind === "opening") {
        notional += Math.abs(amount);
      }
    }
  }
  return {
    lots: pickMonthWealthLotCitations(lots),
    notional,
    trades,
  };
}

function mergePriceCloses(
  primary: Map<string, number>,
  fallback: Map<string, number>,
): Map<string, number> {
  const merged = new Map(fallback);
  for (const [key, value] of primary) merged.set(key, value);
  return merged;
}

function markedMarketValue(row: FleetRow, mark: number): number {
  const last = row.lastPrice ?? 0;
  const mv = row.marketValue ?? 0;
  if (!(mark > 0) || !(last > 0) || !(mv > 0)) return mv;
  return (mv / last) * mark;
}

function monthStartRefs(
  tradable: FleetRow[],
  groups: { symbol: string }[],
  rows: FleetRow[],
): PriceInstrumentRef[] {
  const refs: PriceInstrumentRef[] = [];
  const seen = new Set<string>();
  for (const row of tradable) {
    const symbol = row.symbol.trim().toUpperCase();
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    refs.push({
      symbol: row.symbol,
      assetClass: row.assetClass,
      pricingTicker: row.pricingTicker,
    });
  }
  for (const group of groups) {
    const symbol = group.symbol.trim().toUpperCase();
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    const row = rows.find(
      (item) => item.symbol.trim().toUpperCase() === symbol,
    );
    refs.push({
      symbol,
      assetClass: row?.assetClass ?? "us_equity",
      pricingTicker: row?.pricingTicker ?? null,
    });
  }
  return refs;
}

function lastPriceForGroup(
  group: { accountId: string; symbol: string },
  rows: FleetRow[],
  endCloses: Map<string, number> | null,
): number | null {
  const symbol = group.symbol.toUpperCase();
  const row =
    rows.find(
      (item) =>
        item.accountId === group.accountId &&
        item.symbol.trim().toUpperCase() === symbol,
    ) ?? rows.find((item) => item.symbol.trim().toUpperCase() === symbol);
  if (endCloses && row) {
    const marked = positionStartPrice(row, endCloses);
    if (marked != null && marked > 0) return marked;
  }
  if ((row?.lastPrice ?? 0) > 0) return row?.lastPrice ?? null;
  const any = rows.find(
    (item) =>
      item.symbol.trim().toUpperCase() === symbol && (item.lastPrice ?? 0) > 0,
  );
  return any?.lastPrice ?? null;
}

function lotEconomicMonthPnl(input: {
  groups: PositionEventGroup[];
  rows: FleetRow[];
  tradable: FleetRow[];
  startCloses: Map<string, number>;
  endCloses: Map<string, number> | null;
  monthStart: string;
  nextMonthStart: string;
  netWorth: number;
}): {
  investmentPnl: number;
  investmentRealizedPnl: number;
  investmentDrivers: string[];
} {
  const bySymbol = new Map<string, { total: number; realized: number }>();
  const groupedKeys = new Set<string>();

  for (const group of input.groups) {
    groupedKeys.add(`${group.accountId}:${group.symbol.toUpperCase()}`);
    const startPrice = positionStartPrice(
      input.rows.find(
        (row) => row.symbol.trim().toUpperCase() === group.symbol.toUpperCase(),
      ) ?? {
        symbol: group.symbol,
        assetClass: "us_equity",
        pricingTicker: null,
      },
      input.startCloses,
    );
    const pnl = computeMonthStockEconomicPnl({
      monthStart: input.monthStart,
      nextMonthStart: input.nextMonthStart,
      events: group.events,
      monthStartPrice: startPrice,
      lastPrice: lastPriceForGroup(group, input.rows, input.endCloses),
    });
    const prev = bySymbol.get(group.symbol) ?? { total: 0, realized: 0 };
    bySymbol.set(group.symbol, {
      total: prev.total + pnl.totalPnl,
      realized: prev.realized + pnl.realizedPnl,
    });
  }

  for (const row of input.tradable) {
    const key = `${row.accountId}:${row.symbol.trim().toUpperCase()}`;
    if (groupedKeys.has(key)) continue;
    const lastPrice =
      input.endCloses != null
        ? (positionStartPrice(row, input.endCloses) ?? row.lastPrice ?? 0)
        : (row.lastPrice ?? 0);
    const fallback = estimatePositionMonthPnl({
      symbol: row.symbol,
      marketValue:
        input.endCloses != null
          ? markedMarketValue(row, lastPrice)
          : (row.marketValue ?? 0),
      lastPrice,
      startPrice: positionStartPrice(row, input.startCloses),
    });
    const symbol = row.symbol.trim().toUpperCase();
    const prev = bySymbol.get(symbol) ?? { total: 0, realized: 0 };
    bySymbol.set(symbol, {
      total: prev.total + fallback,
      realized: prev.realized,
    });
  }

  let investmentPnl = 0;
  let investmentRealizedPnl = 0;
  for (const row of bySymbol.values()) {
    investmentPnl += row.total;
    investmentRealizedPnl += row.realized;
  }

  const floor = Math.max(
    BRIDGE_DAY_DRIVER_MIN_ABS,
    Math.max(0, input.netWorth) * BRIDGE_DAY_DRIVER_MIN_AUM_SHARE,
  );
  const investmentDrivers = [...bySymbol.entries()]
    .filter(([symbol, row]) => symbol && Math.abs(row.total) >= floor)
    .sort((a, b) => Math.abs(b[1].total) - Math.abs(a[1].total))
    .slice(0, 2)
    .map(([symbol]) => symbol);

  return { investmentPnl, investmentRealizedPnl, investmentDrivers };
}
