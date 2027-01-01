import "server-only";

import { and, asc, desc, eq, ilike, inArray, not, or, sql } from "drizzle-orm";

import { accountTypeAccentColor } from "@/lib/captain/accounts/accounts-settings-shared";
import type { TransactionType } from "@/lib/captain/core/types";
import {
  computeLogbookNetQuantityFromRows,
  fleetPositionKey,
  foldLogbookNetQuantities,
  foldLogbookReplayNetQuantitiesBySymbol,
} from "@/lib/captain/fleet/fleet-reconcile-shared";
import { CASH_ACTIVITY_TRANSACTION_TYPES } from "@/lib/captain/fleet/fleet-shared";
import { LOGBOOK_CASH_SYMBOLS } from "@/lib/captain/pricing/instrument-identity-shared";
import { logbookNotPortemonnaie } from "@/lib/captain/reports/logbook-portemonnaie";
import { enrichLogbookRowsWithRealizedPnl } from "@/lib/captain/reports/logbook-realized";
import type {
  LogbookListParams,
  LogbookListResult,
  LogbookRow,
  LogbookTotals,
} from "@/lib/captain/reports/logbook-shared";
import {
  applyQuantityMetaToTypeTotals,
  applyReplayNetQuantitiesToFilterTotals,
  buildLogbookPageCount,
  buildLogbookSearchPattern,
  EMPTY_LOGBOOK_FILTER_TOTALS,
  LOGBOOK_CASH_ACCOUNT_TYPE,
  type LogbookSortColumn,
  type LogbookSortDir,
  type LogbookYearOption,
  logbookCashAccountRefLikePattern,
  logbookFilterQuantityMetaFromAggregates,
  logbookFilterTotalsNeedSplitReplay,
  logbookHidesUnscopedCashOpening,
  logbookUnscopedCashAccountHide,
  mapLogbookFilterTotals,
  normalizeLogbookListParams,
  normalizeLogbookSort,
  resolveLogbookListAccountIds,
  resolveLogbookListTransactionTypes,
  resolveLogbookListYears,
} from "@/lib/captain/reports/logbook-shared";
import { normalizeTransactionAmountEur } from "@/lib/captain/reports/transaction-amount-shared";
import {
  signedTransactionAmountEurExpr,
  signedTransactionAmountEurSum,
} from "@/lib/captain/reports/transaction-amount-sql";
import {
  normalizeTransactionQuantity,
  openingBalanceKeepsSign,
} from "@/lib/captain/reports/transaction-quantity-shared";
import {
  signedTransactionQuantityExpr,
  signedTransactionQuantitySum,
} from "@/lib/captain/reports/transaction-quantity-sql";
import { type CaptainDb, withUserDb } from "@/lib/db";
import { accounts, holdings, transactions } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

/** Re-export: position events live in logbook-realized.ts */
export { getLogbookPositionEventsForSymbol } from "@/lib/captain/reports/logbook-realized";
export type {
  LogbookListParams,
  LogbookListResult,
  LogbookRow,
  LogbookTotals,
} from "@/lib/captain/reports/logbook-shared";

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function mapLogbookRow(row: {
  id: string;
  transactionDate: string | Date;
  transactionType: string;
  symbol: string;
  name: string | null;
  quantity: string | number;
  price: string | number | null;
  amount?: string | number | null;
  amountEur: string | number;
  fxRate?: string | number | null;
  fee: string | number | null;
  tax: string | number | null;
  currency: string;
  accountId: string;
  accountName: string;
  accountColor: string | null;
  accountType?: string | null;
  exchange: string | null;
  notes: string | null;
  externalRef?: string | null;
  importHash?: string | null;
}): LogbookRow {
  const type = String(row.transactionType);
  // Base cash is cash-flow signed (buy/outflow −, sell/inflow +).
  const amountEur = normalizeTransactionAmountEur(
    type,
    num(row.amountEur) ?? 0,
  );
  // Native trade notional is always a magnitude (matches write path Math.abs).
  // Do not cash-flow-sign it — form/edit treat amount as unsigned native cash.
  const amountNative = num(row.amount);
  const fxRateRaw = num(row.fxRate);
  return {
    id: row.id,
    transactionDate: String(row.transactionDate),
    transactionType: type,
    symbol: row.symbol,
    name: row.name,
    quantity: normalizeTransactionQuantity(type, num(row.quantity) ?? 0, {
      keepOpeningSign: openingBalanceKeepsSign({
        accountType: row.accountType,
        symbol: row.symbol,
      }),
    }),
    price: num(row.price),
    amount:
      amountNative != null && Number.isFinite(amountNative)
        ? Math.abs(amountNative)
        : Math.abs(amountEur),
    amountEur,
    fxRate:
      fxRateRaw != null && Number.isFinite(fxRateRaw) && fxRateRaw > 0
        ? fxRateRaw
        : 1,
    fee: num(row.fee),
    tax: num(row.tax),
    currency: String(row.currency),
    accountId: row.accountId,
    accountName: row.accountName,
    accountColor: accountTypeAccentColor(row.accountType),
    accountType: row.accountType ?? null,
    exchange: row.exchange?.trim() ? row.exchange.trim() : null,
    notes: row.notes,
    externalRef: row.externalRef?.trim() ? row.externalRef.trim() : null,
    hasImportHash: Boolean(row.importHash?.trim()),
    realizedPnl: null,
  };
}

/** Display name: transaction override, else linked holding. */
const logbookDisplayName = sql<
  string | null
>`coalesce(${transactions.name}, ${holdings.name})`;

function logbookHoldingsJoin() {
  return and(
    eq(holdings.userId, transactions.userId),
    eq(holdings.accountId, transactions.accountId),
    eq(holdings.symbol, transactions.symbol),
  );
}

function buildLogbookWhere(
  userIds: readonly string[],
  params: ReturnType<typeof normalizeLogbookListParams>,
) {
  const conditions = [
    ledgerUserIdPredicate(transactions.userId, userIds),
    logbookNotPortemonnaie(),
  ];

  const accountIds = resolveLogbookListAccountIds(params);
  if (accountIds?.length) {
    conditions.push(inArray(transactions.accountId, accountIds));
  }

  const transactionTypes = resolveLogbookListTransactionTypes(params);
  if (transactionTypes?.length) {
    conditions.push(
      inArray(
        transactions.transactionType,
        transactionTypes as TransactionType[],
      ),
    );
  }
  if (
    logbookHidesUnscopedCashOpening({
      hasAccountScope: Boolean(accountIds?.length),
      transactionTypes,
    })
  ) {
    const cashOpening = and(
      eq(transactions.transactionType, "opening_balance"),
      inArray(sql<string>`upper(${transactions.symbol})`, [
        ...LOGBOOK_CASH_SYMBOLS,
      ]),
    );
    if (cashOpening) conditions.push(not(cashOpening));
  }
  const cashAccountHide = logbookUnscopedCashAccountHide({
    hasAccountScope: Boolean(accountIds?.length),
    transactionTypes,
  });
  if (cashAccountHide !== "off") {
    const walletActivity = or(
      eq(accounts.accountType, LOGBOOK_CASH_ACCOUNT_TYPE),
      sql`lower(btrim(coalesce(${transactions.externalRef}, ''))) like ${logbookCashAccountRefLikePattern()}`,
    );
    if (walletActivity) {
      const excluded =
        cashAccountHide === "except-opening"
          ? or(
              not(walletActivity),
              eq(transactions.transactionType, "opening_balance"),
            )
          : not(walletActivity);
      if (excluded) conditions.push(excluded);
    }
  }

  const years = resolveLogbookListYears(params);
  if (years?.length) {
    conditions.push(
      inArray(
        sql<number>`extract(year from ${transactions.transactionDate})::int`,
        years,
      ),
    );
  }

  const query = params.query;
  if (query) {
    const pattern = buildLogbookSearchPattern(query);
    const searchMatch = or(
      ilike(transactions.symbol, pattern),
      ilike(logbookDisplayName, pattern),
      ilike(accounts.name, pattern),
      ilike(transactions.notes, pattern),
      ilike(transactions.exchange, pattern),
      ilike(transactions.externalRef, pattern),
      ilike(sql`${transactions.transactionType}::text`, pattern),
    );
    if (searchMatch) conditions.push(searchMatch);
  }

  return and(...conditions);
}

function logbookSplitPositionPredicate(
  pairs: ReadonlyArray<{ accountId: string; symbol: string }>,
) {
  if (pairs.length === 0) return sql`false`;
  const clauses = pairs.map((pair) =>
    and(
      eq(transactions.accountId, pair.accountId),
      eq(transactions.symbol, pair.symbol),
    ),
  );
  const first = clauses[0];
  if (clauses.length === 1 && first) return first;
  return or(...clauses);
}

function buildLogbookOrderBy(
  sortBy: LogbookSortColumn,
  sortDir: LogbookSortDir,
) {
  const dir = sortDir === "desc" ? desc : asc;
  const tie =
    sortDir === "desc"
      ? desc(transactions.createdAt)
      : asc(transactions.createdAt);

  switch (sortBy) {
    case "transactionType":
      return [dir(transactions.transactionType), tie];
    case "symbol":
      return [
        dir(transactions.symbol),
        desc(transactions.transactionDate),
        desc(transactions.createdAt),
      ];
    case "name":
      return [dir(logbookDisplayName), tie];
    case "exchange":
      return [dir(transactions.exchange), tie];
    case "accountName":
      return [dir(accounts.name), tie];
    case "quantity":
      return [dir(transactions.quantity), tie];
    case "price":
      return [dir(transactions.price), tie];
    case "fee":
      return [dir(transactions.fee), tie];
    case "tax":
      return [dir(transactions.tax), tie];
    case "amountEur":
      return [dir(transactions.amountEur), tie];
    default:
      return [dir(transactions.transactionDate), tie];
  }
}

const logbookSelect = {
  id: transactions.id,
  transactionDate: transactions.transactionDate,
  transactionType: transactions.transactionType,
  symbol: transactions.symbol,
  name: logbookDisplayName.as("name"),
  quantity: transactions.quantity,
  price: transactions.price,
  amount: transactions.amount,
  amountEur: transactions.amountEur,
  fxRate: transactions.fxRate,
  fee: transactions.fee,
  tax: transactions.tax,
  currency: transactions.currency,
  accountId: transactions.accountId,
  accountName: accounts.name,
  accountColor: accounts.color,
  accountType: accounts.accountType,
  exchange: transactions.exchange,
  notes: transactions.notes,
  externalRef: transactions.externalRef,
  importHash: transactions.importHash,
} as const;

export async function getLogbookTransactionIdsForFilters(
  actorUserId: string,
  filters: {
    query?: string;
    accountId?: string;
    accountIds?: string[];
    transactionType?: string;
    transactionTypes?: string[];
    year?: string | number;
    years?: number[];
  },
  limit: number,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<string[]> {
  const normalized = normalizeLogbookListParams({
    page: 1,
    pageSize: limit,
    query: filters.query,
    accountId: filters.accountId,
    accountIds: filters.accountIds,
    transactionType: filters.transactionType,
    transactionTypes: filters.transactionTypes,
    year: filters.year,
    years: filters.years,
  });

  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  return withHouseholdLedgerDb(scope, async (db) => {
    const where = buildLogbookWhere(scope.filterUserIds, normalized);
    const rows = await db
      .select({ id: transactions.id })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .leftJoin(holdings, logbookHoldingsJoin())
      .where(where)
      .orderBy(desc(transactions.transactionDate), desc(transactions.createdAt))
      .limit(limit + 1);

    return rows.map((row) => row.id);
  });
}

export async function getLogbookRowById(
  actorUserId: string,
  transactionId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<LogbookRow | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  const mapped = await withHouseholdLedgerDb(scope, async (db) => {
    const [row] = await db
      .select(logbookSelect)
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .leftJoin(holdings, logbookHoldingsJoin())
      .where(
        and(
          eq(transactions.id, transactionId),
          ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
          logbookNotPortemonnaie(),
        ),
      )
      .limit(1);

    return row ? mapLogbookRow(row) : null;
  });
  if (!mapped) return null;
  const [enriched] = await enrichLogbookRowsWithRealizedPnl(
    actorUserId,
    [mapped],
    personFilter,
  );
  return enriched ?? null;
}

export async function getLogbookRowsPaginated(
  actorUserId: string,
  params: LogbookListParams = {},
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<LogbookListResult> {
  const normalized = normalizeLogbookListParams(params);
  const { sortBy, sortDir } = normalizeLogbookSort(
    params.sortBy,
    params.sortDir,
  );
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) {
    return {
      rows: [],
      totalCount: 0,
      page: 1,
      pageSize: normalized.pageSize,
      pageCount: 1,
      filterTotals: EMPTY_LOGBOOK_FILTER_TOTALS,
    };
  }
  const userIds = scope.filterUserIds;
  // CSV export: skip filterTotals aggregates + realized P&L (rows only + count).
  const lightweightExport =
    params.enrichRealized === false || normalized.enrichRealized === false;

  const list = await withHouseholdLedgerDb(scope, async (db) => {
    const where = buildLogbookWhere(userIds, normalized);

    if (lightweightExport) {
      // Export path: count + page only (no type/symbol/replay aggregates).
      const offset = (Math.max(1, normalized.page) - 1) * normalized.pageSize;
      const [[countRow], pageRows] = await Promise.all([
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(transactions)
          .innerJoin(accounts, eq(transactions.accountId, accounts.id))
          .leftJoin(holdings, logbookHoldingsJoin())
          .where(where),
        db
          .select(logbookSelect)
          .from(transactions)
          .innerJoin(accounts, eq(transactions.accountId, accounts.id))
          .leftJoin(holdings, logbookHoldingsJoin())
          .where(where)
          .orderBy(...buildLogbookOrderBy(sortBy, sortDir))
          .limit(normalized.pageSize)
          .offset(offset),
      ]);

      const totalCount = countRow?.count ?? 0;
      const pageCount = buildLogbookPageCount(totalCount, normalized.pageSize);
      const page = Math.min(normalized.page, pageCount);

      return {
        rows: pageRows.map(mapLogbookRow),
        totalCount,
        page,
        pageSize: normalized.pageSize,
        pageCount,
        filterTotals: EMPTY_LOGBOOK_FILTER_TOTALS,
      };
    }

    const logbookFrom = db
      .select({
        count: sql<number>`count(*)::int`,
        totalQuantity: signedTransactionQuantitySum,
        totalFee: sql<string>`coalesce(sum(${transactions.fee}), 0)`,
        totalTax: sql<string>`coalesce(sum(${transactions.tax}), 0)`,
        totalAmountEur: signedTransactionAmountEurSum,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .leftJoin(holdings, logbookHoldingsJoin())
      .where(where);

    const typeBreakdownFrom = db
      .select({
        transactionType: transactions.transactionType,
        count: sql<number>`count(*)::int`,
        totalQuantity: sql<string>`coalesce(sum(${signedTransactionQuantityExpr}), 0)`,
        totalFee: sql<string>`coalesce(sum(${transactions.fee}), 0)`,
        totalTax: sql<string>`coalesce(sum(${transactions.tax}), 0)`,
        totalAmountEur: sql<string>`coalesce(sum(${signedTransactionAmountEurExpr}), 0)`,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .leftJoin(holdings, logbookHoldingsJoin())
      .where(where)
      .groupBy(transactions.transactionType);

    const symbolBreakdownFrom = db
      .select({
        symbol: transactions.symbol,
        name: sql<string | null>`max(${logbookDisplayName})`,
        transactionType: transactions.transactionType,
        count: sql<number>`count(*)::int`,
        totalQuantity: sql<string>`coalesce(sum(${signedTransactionQuantityExpr}), 0)`,
        totalFee: sql<string>`coalesce(sum(${transactions.fee}), 0)`,
        totalTax: sql<string>`coalesce(sum(${transactions.tax}), 0)`,
        totalAmountEur: sql<string>`coalesce(sum(${signedTransactionAmountEurExpr}), 0)`,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .leftJoin(holdings, logbookHoldingsJoin())
      .where(where)
      .groupBy(transactions.symbol, transactions.transactionType);

    const currencyBreakdownFrom = db
      .select({
        transactionType: transactions.transactionType,
        currency: transactions.currency,
        totalQuantity: sql<string>`coalesce(sum(${signedTransactionQuantityExpr}), 0)`,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .leftJoin(holdings, logbookHoldingsJoin())
      .where(where)
      .groupBy(transactions.transactionType, transactions.currency);

    const [[aggregateRow], typeBreakdown, symbolBreakdown, currencyBreakdown] =
      await Promise.all([
        logbookFrom,
        typeBreakdownFrom,
        symbolBreakdownFrom,
        currencyBreakdownFrom,
      ]);

    const totalCount = aggregateRow?.count ?? 0;
    let replayNetBySymbol = new Map<string, number>();
    if (logbookFilterTotalsNeedSplitReplay(typeBreakdown)) {
      const splitPositions = await db
        .selectDistinct({
          accountId: transactions.accountId,
          symbol: transactions.symbol,
        })
        .from(transactions)
        .innerJoin(accounts, eq(transactions.accountId, accounts.id))
        .leftJoin(holdings, logbookHoldingsJoin())
        .where(and(where, eq(transactions.transactionType, "stock_split")));
      if (splitPositions.length > 0) {
        const replayRows = await db
          .select({
            accountId: transactions.accountId,
            symbol: transactions.symbol,
            transactionType: transactions.transactionType,
            quantity: transactions.quantity,
            transactionDate: transactions.transactionDate,
            createdAt: transactions.createdAt,
            notes: transactions.notes,
          })
          .from(transactions)
          .innerJoin(accounts, eq(transactions.accountId, accounts.id))
          .leftJoin(holdings, logbookHoldingsJoin())
          .where(and(where, logbookSplitPositionPredicate(splitPositions)));
        replayNetBySymbol = foldLogbookReplayNetQuantitiesBySymbol(replayRows);
      }
    }

    const quantityMeta = logbookFilterQuantityMetaFromAggregates(
      currencyBreakdown.map((row) => ({
        transactionType: String(row.transactionType),
        currency: String(row.currency),
        totalQuantity: row.totalQuantity,
      })),
      symbolBreakdown.map((row) => ({
        transactionType: String(row.transactionType),
        symbol: row.symbol,
      })),
    );
    const baseFilterTotals = mapLogbookFilterTotals(
      {
        totalQuantity: aggregateRow?.totalQuantity,
        totalFee: aggregateRow?.totalFee,
        totalTax: aggregateRow?.totalTax,
        totalAmountEur: aggregateRow?.totalAmountEur,
        quantityCurrencies: quantityMeta.quantityCurrencies,
        quantityUnit: quantityMeta.quantityUnit,
        quantityByCurrency: quantityMeta.quantityByCurrency,
      },
      typeBreakdown.map((row) => {
        const type = String(row.transactionType);
        const meta = quantityMeta.quantityMetaByType.get(type);
        return {
          transactionType: type,
          count: row.count,
          totalQuantity: row.totalQuantity,
          totalFee: row.totalFee,
          totalTax: row.totalTax,
          totalAmountEur: row.totalAmountEur,
          quantityCurrencies: meta?.quantityCurrencies ?? [],
          quantityUnit: meta?.quantityUnit ?? "none",
          quantityByCurrency: meta?.quantityByCurrency ?? [],
        };
      }),
      symbolBreakdown.map((row) => ({
        symbol: row.symbol,
        name: row.name,
        transactionType: String(row.transactionType),
        count: row.count,
        totalQuantity: row.totalQuantity,
        totalFee: row.totalFee,
        totalTax: row.totalTax,
        totalAmountEur: row.totalAmountEur,
      })),
    );
    const filterTotals = applyReplayNetQuantitiesToFilterTotals(
      {
        ...baseFilterTotals,
        byType: applyQuantityMetaToTypeTotals(
          baseFilterTotals.byType,
          quantityMeta.quantityMetaByType,
        ),
      },
      replayNetBySymbol,
    );
    const pageCount = buildLogbookPageCount(totalCount, normalized.pageSize);
    const page = Math.min(normalized.page, pageCount);
    const offset = (page - 1) * normalized.pageSize;

    const rows = await db
      .select(logbookSelect)
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .leftJoin(holdings, logbookHoldingsJoin())
      .where(where)
      .orderBy(...buildLogbookOrderBy(sortBy, sortDir))
      .limit(normalized.pageSize)
      .offset(offset);

    return {
      rows: rows.map(mapLogbookRow),
      totalCount,
      page,
      pageSize: normalized.pageSize,
      pageCount,
      filterTotals,
    };
  });

  if (lightweightExport) {
    return list;
  }

  return {
    ...list,
    rows: await enrichLogbookRowsWithRealizedPnl(
      actorUserId,
      list.rows,
      personFilter,
    ),
  };
}

/** @deprecated Use getLogbookRowsPaginated — kept for tests and legacy callers */
export async function getLogbookRows(
  userId: string,
  limit = 1500,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<LogbookRow[]> {
  const { rows } = await getLogbookRowsPaginated(
    userId,
    {
      page: 1,
      pageSize: limit,
    },
    personFilter,
  );
  return rows;
}

export async function getLogbookTotals(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<LogbookTotals> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) {
    return {
      count: 0,
      buyCount: 0,
      sellCount: 0,
      dividendCount: 0,
      netFlowEur: 0,
    };
  }
  return withHouseholdLedgerDb(scope, async (db) => {
    const [row] = await db
      .select({
        count: sql<number>`count(*)::int`,
        buyCount: sql<number>`count(*) filter (where ${transactions.transactionType} = 'buy')::int`,
        sellCount: sql<number>`count(*) filter (where ${transactions.transactionType} = 'sell')::int`,
        dividendCount: sql<number>`count(*) filter (where ${transactions.transactionType} = 'dividend')::int`,
        netFlowEur: signedTransactionAmountEurSum,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .where(
        and(
          ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
          logbookNotPortemonnaie(),
        ),
      );

    return {
      count: row?.count ?? 0,
      buyCount: row?.buyCount ?? 0,
      sellCount: row?.sellCount ?? 0,
      dividendCount: row?.dividendCount ?? 0,
      netFlowEur: Number(row?.netFlowEur ?? 0),
    };
  });
}

export async function getLogbookAccountCounts(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<Record<string, number>> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return {};
  return withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .select({
        accountId: transactions.accountId,
        count: sql<number>`count(*)::int`,
      })
      .from(transactions)
      .where(ledgerUserIdPredicate(transactions.userId, scope.filterUserIds))
      .groupBy(transactions.accountId);

    return Object.fromEntries(
      rows.map((row) => [row.accountId, row.count ?? 0]),
    );
  });
}

export async function getLastPurchaseDatesByPositionForUserIds(
  userIds: readonly string[],
  symbols: string[] | undefined,
  database: CaptainDb,
): Promise<Map<string, string>> {
  if (userIds.length === 0 || (symbols && symbols.length === 0)) {
    return new Map();
  }
  const conditions = [
    ledgerUserIdPredicate(transactions.userId, userIds),
    eq(transactions.transactionType, "buy"),
  ];
  if (symbols && symbols.length > 0) {
    conditions.push(inArray(transactions.symbol, symbols));
  }
  const rows = await database
    .select({
      accountId: transactions.accountId,
      symbol: transactions.symbol,
      lastPurchaseDate: sql<string>`max(${transactions.transactionDate})`,
    })
    .from(transactions)
    .where(and(...conditions))
    .groupBy(transactions.accountId, transactions.symbol);
  return new Map(
    rows.map((row) => [
      fleetPositionKey(row.accountId, row.symbol),
      row.lastPurchaseDate,
    ]),
  );
}

export async function getLastPurchaseDatesByPosition(
  userId: string,
  symbols?: string[],
  db?: CaptainDb,
): Promise<Map<string, string>> {
  if (db) {
    return getLastPurchaseDatesByPositionForUserIds([userId], symbols, db);
  }
  return withUserDb(userId, (database) =>
    getLastPurchaseDatesByPositionForUserIds([userId], symbols, database),
  );
}

/**
 * Latest logbook activity date per position for cash ledgers
 * (opening_balance, transfer_in/out, buy/sell) — not equity last-buy only.
 * Used so Fleet cash Date + Bridge cash as-of reflect bank-import snapshots.
 */
export async function getLastCashActivityDatesByPositionForUserIds(
  userIds: readonly string[],
  symbols: string[] | undefined,
  database: CaptainDb,
): Promise<Map<string, string>> {
  if (userIds.length === 0 || (symbols && symbols.length === 0)) {
    return new Map();
  }
  const conditions = [
    ledgerUserIdPredicate(transactions.userId, userIds),
    inArray(transactions.transactionType, [...CASH_ACTIVITY_TRANSACTION_TYPES]),
  ];
  if (symbols && symbols.length > 0) {
    conditions.push(inArray(transactions.symbol, symbols));
  }
  const rows = await database
    .select({
      accountId: transactions.accountId,
      symbol: transactions.symbol,
      lastActivityDate: sql<string>`max(${transactions.transactionDate})`,
    })
    .from(transactions)
    .where(and(...conditions))
    .groupBy(transactions.accountId, transactions.symbol);
  return new Map(
    rows.map((row) => [
      fleetPositionKey(row.accountId, row.symbol),
      row.lastActivityDate,
    ]),
  );
}

export async function getLastCashActivityDatesByPosition(
  userId: string,
  symbols?: string[],
  db?: CaptainDb,
): Promise<Map<string, string>> {
  if (db) {
    return getLastCashActivityDatesByPositionForUserIds([userId], symbols, db);
  }
  return withUserDb(userId, (database) =>
    getLastCashActivityDatesByPositionForUserIds([userId], symbols, database),
  );
}

export async function getLogbookNetQuantitiesByPositionForUserIds(
  userIds: readonly string[],
  symbols: string[] | undefined,
  database: CaptainDb,
): Promise<Map<string, { netQuantity: number; eventCount: number }>> {
  if (userIds.length === 0 || (symbols && symbols.length === 0)) {
    return new Map();
  }
  const conditions = [ledgerUserIdPredicate(transactions.userId, userIds)];
  if (symbols && symbols.length > 0) {
    conditions.push(inArray(transactions.symbol, symbols));
  }
  const rows = await database
    .select({
      accountId: transactions.accountId,
      symbol: transactions.symbol,
      transactionType: transactions.transactionType,
      quantity: transactions.quantity,
      transactionDate: transactions.transactionDate,
      createdAt: transactions.createdAt,
      notes: transactions.notes,
      price: transactions.price,
      amountEur: transactions.amountEur,
      fee: transactions.fee,
    })
    .from(transactions)
    .where(and(...conditions));
  return foldLogbookNetQuantities(rows);
}

export async function getLogbookNetQuantitiesByPosition(
  userId: string,
  symbols?: string[],
  db?: CaptainDb,
): Promise<Map<string, { netQuantity: number; eventCount: number }>> {
  if (db) {
    return getLogbookNetQuantitiesByPositionForUserIds([userId], symbols, db);
  }
  return withUserDb(userId, (database) =>
    getLogbookNetQuantitiesByPositionForUserIds([userId], symbols, database),
  );
}

export async function getLogbookNetQuantityForAccount(
  actorUserId: string,
  symbol: string,
  accountId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ netQuantity: number; eventCount: number }> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) {
    return { netQuantity: 0, eventCount: 0 };
  }
  return withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .select({
        transactionType: transactions.transactionType,
        quantity: transactions.quantity,
        transactionDate: transactions.transactionDate,
        createdAt: transactions.createdAt,
        notes: transactions.notes,
        price: transactions.price,
        amountEur: transactions.amountEur,
        fee: transactions.fee,
      })
      .from(transactions)
      .where(
        and(
          ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
          eq(transactions.symbol, symbol),
          eq(transactions.accountId, accountId),
        ),
      );

    return computeLogbookNetQuantityFromRows(rows, symbol);
  });
}

export async function getLogbookYearsWithData(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<LogbookYearOption[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  return withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .select({
        year: sql<number>`extract(year from ${transactions.transactionDate})::int`,
        count: sql<number>`count(*)::int`,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .where(
        and(
          ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
          logbookNotPortemonnaie(),
        ),
      )
      .groupBy(sql`extract(year from ${transactions.transactionDate})`)
      .orderBy(
        desc(sql`extract(year from ${transactions.transactionDate})::int`),
      );

    return rows
      .map((row) => ({
        year: row.year,
        count: row.count ?? 0,
      }))
      .filter((row) => Number.isInteger(row.year) && row.year > 0);
  });
}

export async function getLogbookPageData(
  userId: string,
  params: LogbookListParams = {},
  personFilter: HouseholdPersonFilter = { kind: "all" },
) {
  const [list, totals] = await Promise.all([
    getLogbookRowsPaginated(userId, params, personFilter),
    getLogbookTotals(userId, personFilter),
  ]);

  const accounts = Array.from(
    new Map(
      list.rows.map((r) => [
        r.accountId,
        {
          id: r.accountId,
          name: r.accountName,
          color: r.accountColor,
          accountType: r.accountType,
        },
      ]),
    ).values(),
  ).sort((a, b) => a.name.localeCompare(b.name));

  return { ...list, totals, accounts };
}
