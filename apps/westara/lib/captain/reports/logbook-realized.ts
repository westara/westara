import "server-only";

import { and, eq, or, sql } from "drizzle-orm";

import { isBtcWatchNonRealizingExit } from "@/lib/captain/btc-watch/btc-watch-map-txs-shared";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import { loadCostBasisMethod } from "@/lib/captain/ledger/cost-basis-method";
import {
  type CostBasisMethod,
  normalizeCostBasisMethod,
} from "@/lib/captain/ledger/cost-basis-method-shared";
import {
  type LogbookRealizedPnl,
  logbookRealizedFromSlice,
} from "@/lib/captain/reports/logbook-realized-shared";
import type { LogbookRow } from "@/lib/captain/reports/logbook-shared";
import {
  computeRealizedPnlByEventId,
  isRealizedExitTransactionType,
  type RealizedSellEvent,
} from "@/lib/captain/reports/realized-from-logbook-shared";
import { accounts, transactions } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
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

function positionKey(accountId: string, symbol: string): string {
  return `${accountId}:${symbol.toUpperCase()}`;
}

function mapEventRow(row: {
  id: string;
  transactionType: string;
  quantity: string | number | null;
  price: string | number | null;
  amountEur: string | number | null;
  fee: string | number | null;
  feeBase?: string | number | null;
  tax: string | number | null;
  taxBase?: string | number | null;
  currency?: string | null;
  transactionDate: string | Date;
  createdAt: Date | null;
  notes: string | null;
  externalRef?: string | null;
}): RealizedSellEvent {
  const fee = num(row.fee) ?? 0;
  const tax = num(row.tax) ?? 0;
  const feeBaseCol = num(row.feeBase);
  const taxBaseCol = num(row.taxBase);
  // Only treat native fee/tax as portfolio-base when trade currency is base
  // (legacy EUR rows without fee_base). Never invent EUR from USD fee units.
  const currency = String(row.currency ?? DEFAULT_PORTFOLIO_BASE)
    .trim()
    .toUpperCase();
  const isBaseCurrency =
    currency === DEFAULT_PORTFOLIO_BASE || currency.length === 0;
  return {
    id: row.id,
    transactionType: String(row.transactionType),
    quantity: num(row.quantity) ?? 0,
    price: num(row.price),
    amountEur: num(row.amountEur) ?? 0,
    fee,
    feeBase: feeBaseCol ?? (isBaseCurrency ? fee : null),
    tax,
    taxBase: taxBaseCol ?? (isBaseCurrency ? tax : null),
    transactionDate: String(row.transactionDate),
    createdAt: row.createdAt,
    notes: row.notes,
    externalRef: row.externalRef ?? null,
  };
}

const eventSelect = {
  id: transactions.id,
  userId: transactions.userId,
  accountId: transactions.accountId,
  symbol: transactions.symbol,
  transactionType: transactions.transactionType,
  quantity: transactions.quantity,
  price: transactions.price,
  amountEur: transactions.amountEur,
  fee: transactions.fee,
  feeBase: transactions.feeBase,
  tax: transactions.tax,
  taxBase: transactions.taxBase,
  currency: transactions.currency,
  transactionDate: transactions.transactionDate,
  createdAt: transactions.createdAt,
  notes: transactions.notes,
  externalRef: transactions.externalRef,
} as const;

async function loadCostBasisMethodsByUserId(
  db: CaptainDb,
  userIds: readonly string[],
): Promise<Map<string, CostBasisMethod>> {
  const methods = new Map<string, CostBasisMethod>();
  for (const userId of new Set(userIds)) {
    methods.set(userId, await loadCostBasisMethod(db, userId));
  }
  return methods;
}

/**
 * Attach realized P&L (FIFO by default) to sell/transfer_out rows.
 * Loads full position history for each account+symbol that has an exit in `rows`.
 * Lots and cost-basis method stay per person (never mixed across household books).
 */
export async function enrichLogbookRowsWithRealizedPnl(
  actorUserId: string,
  rows: LogbookRow[],
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<LogbookRow[]> {
  const exitKeys = new Set<string>();
  for (const row of rows) {
    if (!isRealizedExitTransactionType(row.transactionType)) continue;
    exitKeys.add(positionKey(row.accountId, row.symbol));
  }
  if (exitKeys.size === 0) return rows;

  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return rows;

  const pairs = [...exitKeys].map((key) => {
    const sep = key.indexOf(":");
    return {
      accountId: key.slice(0, sep),
      symbol: key.slice(sep + 1),
    };
  });

  const pairPredicates = pairs.map((pair) =>
    and(
      eq(transactions.accountId, pair.accountId),
      sql`upper(${transactions.symbol}) = ${pair.symbol}`,
    ),
  );
  const pairFilter =
    pairPredicates.length === 1 ? pairPredicates[0] : or(...pairPredicates);

  const { eventRows, methods } = await withHouseholdLedgerDb(
    scope,
    async (db) => {
      const eventRows = await db
        .select(eventSelect)
        .from(transactions)
        .where(
          and(
            ledgerUserIdPredicate(transactions.userId, scope.filterUserIds),
            pairFilter,
          ),
        );
      const methods = await loadCostBasisMethodsByUserId(
        db,
        eventRows.map((row) => row.userId),
      );
      return { eventRows, methods };
    },
  );

  const eventsByOwnerPosition = new Map<string, RealizedSellEvent[]>();
  const methodByOwnerPosition = new Map<string, CostBasisMethod>();
  for (const row of eventRows) {
    const key = positionKey(row.accountId, row.symbol);
    if (!exitKeys.has(key)) continue;
    const ownerKey = `${row.userId}:${key}`;
    const list = eventsByOwnerPosition.get(ownerKey) ?? [];
    list.push(mapEventRow(row));
    eventsByOwnerPosition.set(ownerKey, list);
    methodByOwnerPosition.set(
      ownerKey,
      methods.get(row.userId) ?? normalizeCostBasisMethod(undefined),
    );
  }

  const realizedByEventId = new Map<string, LogbookRealizedPnl>();
  for (const [ownerKey, events] of eventsByOwnerPosition) {
    const method =
      methodByOwnerPosition.get(ownerKey) ??
      normalizeCostBasisMethod(undefined);
    for (const [eventId, slice] of computeRealizedPnlByEventId(
      events,
      method,
    )) {
      realizedByEventId.set(eventId, logbookRealizedFromSlice(slice));
    }
  }

  return rows.map((row) => {
    if (!isRealizedExitTransactionType(row.transactionType)) return row;
    if (isBtcWatchNonRealizingExit(row.transactionType, row.externalRef)) {
      return { ...row, realizedPnl: null };
    }
    return {
      ...row,
      realizedPnl: realizedByEventId.get(row.id) ?? null,
    };
  });
}

async function loadPositionEventsAndCostBasis(
  actorUserId: string,
  accountId: string,
  symbol: string,
  personFilter: HouseholdPersonFilter,
): Promise<{ events: RealizedSellEvent[]; costBasisMethod: CostBasisMethod }> {
  const fallback = {
    events: [] as RealizedSellEvent[],
    costBasisMethod: normalizeCostBasisMethod(undefined),
  };
  const normalizedSymbol = symbol.trim().toUpperCase();
  if (!accountId || !normalizedSymbol) return fallback;

  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return fallback;

  return withHouseholdLedgerDb(scope, async (db) => {
    const [account] = await db
      .select({ userId: accounts.userId })
      .from(accounts)
      .where(
        and(
          eq(accounts.id, accountId),
          ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    if (!account) return fallback;

    const [rows, costBasisMethod] = await Promise.all([
      db
        .select(eventSelect)
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, account.userId),
            eq(transactions.accountId, accountId),
            sql`upper(${transactions.symbol}) = ${normalizedSymbol}`,
          ),
        ),
      loadCostBasisMethod(db, account.userId),
    ]);

    return {
      events: rows.map(mapEventRow),
      costBasisMethod,
    };
  });
}

/** Position history for live sell realized preview in the trade sheet. */
export async function getLogbookPositionEventsForSymbol(
  actorUserId: string,
  accountId: string,
  symbol: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<RealizedSellEvent[]> {
  const { events } = await loadPositionEventsAndCostBasis(
    actorUserId,
    accountId,
    symbol,
    personFilter,
  );
  return events;
}

/** Position lots + that person's cost-basis method (FIFO stays per book). */
export async function getLogbookPositionEventsAndCostBasis(
  actorUserId: string,
  accountId: string,
  symbol: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ events: RealizedSellEvent[]; costBasisMethod: CostBasisMethod }> {
  return loadPositionEventsAndCostBasis(
    actorUserId,
    accountId,
    symbol,
    personFilter,
  );
}

/**
 * Attach realized P&L to a thin transaction list (e.g. fleet position sheet).
 * Requires accountId so cost-basis history stays position-scoped.
 */
export async function attachRealizedPnlToTransactions<
  T extends { id: string; transactionType: string },
>(
  actorUserId: string,
  symbol: string,
  accountId: string | null | undefined,
  rows: T[],
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<Array<T & { realizedPnl: LogbookRealizedPnl | null }>> {
  const hasExit = rows.some((tx) =>
    isRealizedExitTransactionType(String(tx.transactionType)),
  );
  if (!hasExit || !accountId) {
    return rows.map((tx) => ({ ...tx, realizedPnl: null }));
  }

  const { events, costBasisMethod } = await loadPositionEventsAndCostBasis(
    actorUserId,
    accountId,
    symbol,
    personFilter,
  );
  const byId = computeRealizedPnlByEventId(events, costBasisMethod);

  return rows.map((tx) => {
    if (!isRealizedExitTransactionType(String(tx.transactionType))) {
      return { ...tx, realizedPnl: null };
    }
    const slice = byId.get(tx.id);
    return {
      ...tx,
      realizedPnl: slice ? logbookRealizedFromSlice(slice) : null,
    };
  });
}
