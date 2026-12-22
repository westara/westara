import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { accountTypeAccentColor } from "@/lib/captain/accounts/accounts-settings-shared";
import type { ClosedRoundEvent } from "@/lib/captain/reports/closed-positions-from-logbook-shared";
import { positionEventOwnerPositionKey } from "@/lib/captain/reports/logbook-position-events-shared";
import { logbookCountsTowardPositionQuantity } from "@/lib/captain/reports/logbook-shared";
import { type CaptainDb, withUserDb } from "@/lib/db";
import {
  accounts,
  transactions,
  userInstruments,
} from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type PositionEventGroup = {
  /** Book owner — FIFO/lots never mix across this id. */
  userId: string;
  accountId: string;
  symbol: string;
  accountName: string;
  accountColor: string | null;
  accountType?: string | null;
  events: ClosedRoundEvent[];
  latestTxName: string | null;
};

/** Enum values used in position event SQL filters (excludes fee). */
type PositionEventTxType =
  | "buy"
  | "sell"
  | "transfer_in"
  | "transfer_out"
  | "opening_balance"
  | "dividend"
  | "stock_split";

/**
 * Transaction types that change position quantity (open projection / closed / realized).
 * Filter at SQL so fee noise never leaves Postgres.
 * Note: `opening_balance` is loaded here; pure engines treat it as a **lot replace**,
 * not a stack (see holdings-from-logbook-shared / realized-from-logbook-shared).
 */
export const POSITION_QTY_TRANSACTION_TYPES = [
  "buy",
  "sell",
  "transfer_in",
  "transfer_out",
  "opening_balance",
] as const satisfies readonly PositionEventTxType[];

/** Realized P&L needs stock_split for share/lot-cost scaling. */
export const REALIZED_EVENT_TRANSACTION_TYPES = [
  ...POSITION_QTY_TRANSACTION_TYPES,
  "stock_split",
] as const satisfies readonly PositionEventTxType[];

/** Closed rounds optionally attribute in-round dividends. */
export const CLOSED_EVENT_TRANSACTION_TYPES = [
  ...POSITION_QTY_TRANSACTION_TYPES,
  "dividend",
] as const satisfies readonly PositionEventTxType[];

export type LoadPositionEventGroupsOptions = {
  includeDividends?: boolean;
  includeStockSplits?: boolean;
};

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function txNameSortKey(transactionDate: string, createdAt: Date): string {
  return `${transactionDate}|${createdAt.toISOString()}`;
}

function resolveEventTransactionTypes(
  options?: LoadPositionEventGroupsOptions,
): PositionEventTxType[] {
  const types = new Set<PositionEventTxType>(POSITION_QTY_TRANSACTION_TYPES);
  if (options?.includeDividends) types.add("dividend");
  if (options?.includeStockSplits) types.add("stock_split");
  return [...types];
}

/** Per-person FIFO groups concatenated for All — never one household lot stream. */
export async function loadPositionEventGroupsForLedger(
  actorUserId: string,
  options?: LoadPositionEventGroupsOptions,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{
  groups: PositionEventGroup[];
  instrumentNames: Map<string, string>;
}> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) {
    return { groups: [], instrumentNames: new Map() };
  }
  return withHouseholdLedgerDb(scope, (db) =>
    loadPositionEventGroupsFromDbForUserIds(db, scope.filterUserIds, options),
  );
}

export async function loadPositionEventGroupsFromDb(
  db: CaptainDb,
  userId: string,
  options?: LoadPositionEventGroupsOptions,
): Promise<{
  groups: PositionEventGroup[];
  instrumentNames: Map<string, string>;
}> {
  return loadPositionEventGroupsFromDbForUserIds(db, [userId], options);
}

/** One query for Me or All. Groups are keyed by owner + depot + ticker. */
export async function loadPositionEventGroupsFromDbForUserIds(
  db: CaptainDb,
  userIds: readonly string[],
  options?: LoadPositionEventGroupsOptions,
): Promise<{
  groups: PositionEventGroup[];
  instrumentNames: Map<string, string>;
}> {
  if (userIds.length === 0) {
    return { groups: [], instrumentNames: new Map() };
  }
  const includeDividends = options?.includeDividends ?? false;
  const includeStockSplits = options?.includeStockSplits ?? false;
  const eventTypes = resolveEventTransactionTypes({
    includeDividends,
    includeStockSplits,
  });

  // SQL type filter: large logbooks often have fees/cash/notes that never
  // affect closed/realized math — skip them at the wire + scan layer.
  const txRows = await db
    .select({
      userId: transactions.userId,
      accountId: transactions.accountId,
      accountName: accounts.name,
      accountColor: accounts.color,
      accountType: accounts.accountType,
      symbol: transactions.symbol,
      name: transactions.name,
      transactionType: transactions.transactionType,
      quantity: transactions.quantity,
      price: transactions.price,
      amountEur: transactions.amountEur,
      fee: transactions.fee,
      feeBase: transactions.feeBase,
      tax: transactions.tax,
      taxBase: transactions.taxBase,
      transactionDate: transactions.transactionDate,
      createdAt: transactions.createdAt,
      notes: transactions.notes,
      externalRef: transactions.externalRef,
    })
    .from(transactions)
    .innerJoin(accounts, eq(transactions.accountId, accounts.id))
    .where(
      and(
        ledgerUserIdPredicate(transactions.userId, userIds),
        inArray(transactions.transactionType, eventTypes),
      ),
    );

  const symbols = [...new Set(txRows.map((row) => row.symbol.toUpperCase()))];
  const instrumentRows =
    symbols.length > 0
      ? await db
          .select({
            symbol: userInstruments.symbol,
            name: userInstruments.name,
          })
          .from(userInstruments)
          .where(
            and(
              ledgerUserIdPredicate(userInstruments.userId, userIds),
              inArray(userInstruments.symbol, symbols),
            ),
          )
      : [];

  const instrumentNames = new Map(
    instrumentRows.map((row) => [row.symbol.toUpperCase(), row.name ?? ""]),
  );

  const groupMap = new Map<
    string,
    PositionEventGroup & { latestTxNameKey: string | null }
  >();

  for (const row of txRows) {
    const key = positionEventOwnerPositionKey(
      row.userId,
      row.accountId,
      row.symbol,
    );
    const group = groupMap.get(key) ?? {
      userId: row.userId,
      accountId: row.accountId,
      symbol: row.symbol.toUpperCase(),
      accountName: row.accountName,
      accountColor: accountTypeAccentColor(row.accountType),
      accountType: row.accountType,
      events: [],
      latestTxName: null,
      latestTxNameKey: null,
    };

    const trimmedName = row.name?.trim();
    if (trimmedName) {
      const nameKey = txNameSortKey(String(row.transactionDate), row.createdAt);
      if (
        !group.latestTxNameKey ||
        nameKey.localeCompare(group.latestTxNameKey) > 0
      ) {
        group.latestTxName = trimmedName;
        group.latestTxNameKey = nameKey;
      }
    }

    const includeForPosition = logbookCountsTowardPositionQuantity(
      row.transactionType,
    );
    const isDividend = includeDividends && row.transactionType === "dividend";
    const isSplit = includeStockSplits && row.transactionType === "stock_split";

    if (includeForPosition || isDividend || isSplit) {
      group.events.push({
        transactionType: row.transactionType,
        quantity: num(row.quantity) ?? 0,
        price: num(row.price),
        amountEur: num(row.amountEur) ?? 0,
        fee: num(row.fee) ?? 0,
        feeBase: num(row.feeBase) ?? num(row.fee) ?? 0,
        tax: num(row.tax) ?? 0,
        taxBase: num(row.taxBase) ?? num(row.tax) ?? 0,
        transactionDate: String(row.transactionDate),
        createdAt: row.createdAt,
        notes: row.notes ?? undefined,
        externalRef: row.externalRef ?? null,
      });
    }

    groupMap.set(key, group);
  }

  return {
    groups: [...groupMap.values()].map(
      ({ latestTxNameKey: _ignored, ...group }) => group,
    ),
    instrumentNames,
  };
}

export async function loadPositionEventGroups(
  userId: string,
  options?: LoadPositionEventGroupsOptions,
): Promise<{
  groups: PositionEventGroup[];
  instrumentNames: Map<string, string>;
}> {
  return withUserDb(userId, (db) =>
    loadPositionEventGroupsFromDb(db, userId, options),
  );
}
