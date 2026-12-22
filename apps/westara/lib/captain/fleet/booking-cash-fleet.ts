import "server-only";

import { and, eq, inArray, max, ne, sql } from "drizzle-orm";

import {
  isManualCashBalanceAccount,
  loadCashWalletBalances,
} from "@/lib/captain/accounts/cash-wallet-balance";
import { notClearedHashedTwinClause } from "@/lib/captain/budget/budget-transactions-visibility";
import {
  BOOKING_CASH_EXCLUDED_SPLIT_ROLE,
  type BookingCashAccount,
  bookingCashFleetRows,
} from "@/lib/captain/fleet/booking-cash-fleet-shared";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import type { CaptainDb } from "@/lib/db";
import {
  accounts,
  bankAisConnections,
  budgetTransactions,
} from "@/lib/db/domain-schema";
import { ledgerUserIdPredicate } from "@/lib/household/ledger-scope";

function isoDate(value: string | Date | null | undefined): string | null {
  if (value == null) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return value.toISOString().slice(0, 10);
  }
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, 10) : null;
}

function num(value: string | number | null | undefined): number {
  if (value == null) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Fleet cash for manual Bargeld, from the shared Bargeld balance
 * (loadCashWalletBalances: logbook + Haushaltsbuch bookings).
 * - `rows`: accounts without a cash holding (Istwerte only).
 * - `heldBalances`: manual accounts that do hold cash; the caller sets the
 *   holding row to this value so Konten, net worth and allocation match the
 *   card. Bank-linked / connected cash is never overridden.
 */
export async function loadBookingCashFleet(
  db: CaptainDb,
  userIds: readonly string[],
  heldCashAccountIds: ReadonlySet<string>,
): Promise<{ rows: FleetRow[]; heldBalances: Map<string, number> }> {
  const heldBalances = new Map<string, number>();
  if (userIds.length === 0) return { rows: [], heldBalances };
  const cashAccounts = await db
    .select({
      id: accounts.id,
      name: accounts.name,
      ownerLabel: accounts.ownerLabel,
      accountType: accounts.accountType,
      nativeCurrency: accounts.nativeCurrency,
      connectionStatus: accounts.connectionStatus,
    })
    .from(accounts)
    .where(
      and(
        ledgerUserIdPredicate(accounts.userId, userIds),
        eq(accounts.isActive, true),
        eq(accounts.accountType, "bank_cash"),
      ),
    );
  if (cashAccounts.length === 0) return { rows: [], heldBalances };

  const ids = cashAccounts.map((row) => row.id);
  const [actuals, links] = await Promise.all([
    db
      .select({
        accountId: budgetTransactions.accountId,
        count: sql<number>`count(*)::int`,
        net: sql<string>`coalesce(sum(case
          when ${budgetTransactions.flow} = 'income' then abs(${budgetTransactions.amount}::numeric)
          else -abs(${budgetTransactions.amount}::numeric)
        end), 0)`,
        lastDate: max(budgetTransactions.date),
      })
      .from(budgetTransactions)
      .where(
        and(
          ledgerUserIdPredicate(budgetTransactions.userId, userIds),
          inArray(budgetTransactions.accountId, ids),
          // Identity + unsplit only. Legs repeat that amount (bookingCashActualsBook).
          sql`${budgetTransactions.splitRole} is distinct from ${BOOKING_CASH_EXCLUDED_SPLIT_ROLE}`,
          notClearedHashedTwinClause(),
        ),
      )
      .groupBy(budgetTransactions.accountId),
    db
      .select({ accountId: bankAisConnections.accountId })
      .from(bankAisConnections)
      .where(
        and(
          ledgerUserIdPredicate(bankAisConnections.userId, userIds),
          inArray(bankAisConnections.accountId, ids),
          ne(bankAisConnections.status, "revoked"),
        ),
      ),
  ]);

  const actualsByAccount = new Map<
    string,
    { count: number; net: number; lastDate: string | null }
  >();
  for (const row of actuals) {
    if (!row.accountId) continue;
    actualsByAccount.set(row.accountId, {
      count: row.count ?? 0,
      net: num(row.net),
      lastDate: isoDate(row.lastDate),
    });
  }
  const linked = new Set(
    links.map((row) => row.accountId).filter((id): id is string => Boolean(id)),
  );
  const manualIds = cashAccounts
    .filter((row) =>
      isManualCashBalanceAccount({
        accountType: row.accountType,
        connectionStatus: row.connectionStatus,
        hasBankLink: linked.has(row.id),
        nativeCurrency: row.nativeCurrency,
      }),
    )
    .map((row) => row.id);
  const balances = await loadCashWalletBalances(db, userIds, manualIds);
  for (const id of manualIds) {
    if (heldCashAccountIds.has(id)) heldBalances.set(id, balances.get(id) ?? 0);
  }

  const missing = cashAccounts.filter((row) => !heldCashAccountIds.has(row.id));
  const input: BookingCashAccount[] = missing.map((row) => {
    const book = actualsByAccount.get(row.id);
    const shared = balances.get(row.id);
    return {
      id: row.id,
      name: row.name,
      ownerLabel: row.ownerLabel,
      accountType: row.accountType,
      nativeCurrency: row.nativeCurrency,
      connectionStatus: row.connectionStatus,
      hasBankLink: linked.has(row.id),
      actualsNet: shared ?? book?.net ?? 0,
      actualsCount:
        shared != null && shared !== 0
          ? Math.max(book?.count ?? 0, 1)
          : (book?.count ?? 0),
      lastActualsDate: book?.lastDate ?? null,
    };
  });
  return {
    rows: bookingCashFleetRows(input, heldCashAccountIds),
    heldBalances,
  };
}

/** Rows-only wrapper (accounts without a cash holding). */
export async function loadBookingCashFleetRows(
  db: CaptainDb,
  userIds: readonly string[],
  heldCashAccountIds: ReadonlySet<string>,
): Promise<FleetRow[]> {
  return (await loadBookingCashFleet(db, userIds, heldCashAccountIds)).rows;
}
