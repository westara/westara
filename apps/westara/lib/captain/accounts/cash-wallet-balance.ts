import "server-only";

import { and, eq, inArray, ne } from "drizzle-orm";

import {
  cashAccountBalance,
  cashWalletLogbookEventValue,
  isCashBalanceMissing,
  isManualCashBalanceAccount,
  type MissingCashBalance,
} from "@/lib/captain/accounts/cash-balance-shared";
import { notClearedHashedTwinClause } from "@/lib/captain/budget/budget-transactions-visibility";
import { bookingCashActualsBook } from "@/lib/captain/fleet/booking-cash-fleet-shared";
import { normalizeLedgerEventDate } from "@/lib/captain/ledger/stock-split-shared";
import type { CaptainDb } from "@/lib/db";
import { cashWalletLinks } from "@/lib/db/cash-wallet-schema";
import {
  bankAisConnections,
  budgetTransactions,
  accounts as ledgerAccounts,
  transactions,
} from "@/lib/db/domain-schema";
import { ledgerUserIdPredicate } from "@/lib/household/ledger-scope";

export { isManualCashBalanceAccount };

function num(value: string | number | null | undefined): number {
  if (value == null) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

export type CashWalletBook = {
  balance: number;
  /** Opening balance or any other logbook movement on the account. */
  hasLogbook: boolean;
  /** Bookings in `balance`: dated after the latest opening. */
  bookingCount: number;
  lastBookingDate: string | null;
  /** Day the balance holds for: its latest logbook movement or booking. */
  asOfDate: string | null;
};

/**
 * The one Bargeld balance (EUR) per manual cash account: signed logbook
 * (cashAccountBalance) plus net budget bookings dated after the latest
 * opening_balance (a statement snapshot already contains earlier bookings).
 * Used by the Bargeld card, the fleet cash row (net worth, allocation) and
 * the Konten row, so all four show the same number.
 */
export async function loadCashWalletBooks(
  db: CaptainDb,
  userIds: readonly string[],
  accountIds: readonly string[],
  /** Account → last day that counts (YYYY-MM-DD). Omitted: everything. */
  asOfByAccount?: ReadonlyMap<string, string>,
): Promise<Map<string, CashWalletBook>> {
  const out = new Map<string, CashWalletBook>();
  if (accountIds.length === 0 || userIds.length === 0) return out;
  const ids = [...new Set(accountIds)];
  const [logbook, actuals] = await Promise.all([
    db
      .select({
        accountId: transactions.accountId,
        transactionType: transactions.transactionType,
        amountEur: transactions.amountEur,
        quantity: transactions.quantity,
        transactionDate: transactions.transactionDate,
        createdAt: transactions.createdAt,
      })
      .from(transactions)
      .where(
        and(
          ledgerUserIdPredicate(transactions.userId, userIds),
          inArray(transactions.accountId, ids),
        ),
      ),
    db
      .select({
        accountId: budgetTransactions.accountId,
        flow: budgetTransactions.flow,
        amount: budgetTransactions.amount,
        splitRole: budgetTransactions.splitRole,
        date: budgetTransactions.date,
      })
      .from(budgetTransactions)
      .where(
        and(
          ledgerUserIdPredicate(budgetTransactions.userId, userIds),
          inArray(budgetTransactions.accountId, ids),
          notClearedHashedTwinClause(),
        ),
      ),
  ]);
  for (const id of ids) {
    const asOf = asOfByAccount?.get(id);
    const counts = (date: string | null) =>
      asOf == null || (date ?? "") <= asOf;
    const events = logbook
      .filter((row) => row.accountId === id)
      .map((row) => ({
        transactionType: row.transactionType,
        value: cashWalletLogbookEventValue({
          transactionType: row.transactionType,
          amountEur: num(row.amountEur),
          quantity: num(row.quantity),
        }),
        transactionDate: normalizeLedgerEventDate(row.transactionDate),
        createdAt: row.createdAt,
      }))
      .filter((event) => counts(event.transactionDate));
    const lastOpening = events
      .filter((event) => event.transactionType === "opening_balance")
      .reduce(
        (max, event) =>
          event.transactionDate > max ? event.transactionDate : max,
        "",
      );
    const book = bookingCashActualsBook(
      actuals
        .filter((row) => row.accountId === id)
        .map((row) => ({
          flow: row.flow,
          amount: row.amount,
          splitRole: row.splitRole,
          date: normalizeLedgerEventDate(row.date as string | Date | null),
        }))
        .filter((row) => counts(row.date))
        .filter((row) => !lastOpening || (row.date ?? "") > lastOpening),
    );
    out.set(id, {
      balance: Math.round((cashAccountBalance(events) + book.net) * 100) / 100,
      hasLogbook: events.length > 0,
      bookingCount: book.count,
      lastBookingDate: book.lastDate,
      asOfDate:
        events.reduce(
          (max, event) =>
            event.transactionDate > max ? event.transactionDate : max,
          book.lastDate ?? "",
        ) || null,
    });
  }
  return out;
}

export async function loadCashWalletBalances(
  db: CaptainDb,
  userIds: readonly string[],
  accountIds: readonly string[],
): Promise<Map<string, number>> {
  const books = await loadCashWalletBooks(db, userIds, accountIds);
  return new Map([...books].map(([id, book]) => [id, book.balance]));
}

/**
 * Which of these manual cash accounts have bookings but no balance.
 * Wallet links are read only when an account could be one.
 */
export async function findMissingCashBalances(
  db: CaptainDb,
  userIds: readonly string[],
  accounts: readonly {
    id: string;
    name?: string | null;
    isPortemonnaie?: boolean | null;
  }[],
  books: ReadonlyMap<string, CashWalletBook>,
): Promise<Map<string, MissingCashBalance>> {
  const out = new Map<string, MissingCashBalance>();
  for (const account of accounts) {
    const book = books.get(account.id);
    if (!book || !isCashBalanceMissing({ ...book, ...account })) continue;
    out.set(account.id, {
      bookingCount: book.bookingCount,
      lastBookingDate: book.lastBookingDate,
    });
  }
  if (out.size === 0) return out;
  const wallets = await db
    .select({ id: cashWalletLinks.walletAccountId })
    .from(cashWalletLinks)
    .where(
      and(
        ledgerUserIdPredicate(cashWalletLinks.userId, userIds),
        inArray(cashWalletLinks.walletAccountId, [...out.keys()]),
      ),
    );
  for (const wallet of wallets) out.delete(wallet.id);
  return out;
}

/** Same accounts, read from the ledger for a caller that has no rows yet. */
export async function loadMissingCashBalances(
  db: CaptainDb,
  userIds: readonly string[],
): Promise<Map<string, MissingCashBalance>> {
  if (userIds.length === 0) return new Map();
  const cashAccounts = await db
    .select({
      id: ledgerAccounts.id,
      name: ledgerAccounts.name,
      accountType: ledgerAccounts.accountType,
      nativeCurrency: ledgerAccounts.nativeCurrency,
      connectionStatus: ledgerAccounts.connectionStatus,
      isPortemonnaie: ledgerAccounts.isPortemonnaie,
    })
    .from(ledgerAccounts)
    .where(
      and(
        ledgerUserIdPredicate(ledgerAccounts.userId, userIds),
        eq(ledgerAccounts.accountType, "bank_cash"),
      ),
    );
  if (cashAccounts.length === 0) return new Map();
  const links = await db
    .select({ accountId: bankAisConnections.accountId })
    .from(bankAisConnections)
    .where(
      and(
        ledgerUserIdPredicate(bankAisConnections.userId, userIds),
        ne(bankAisConnections.status, "revoked"),
      ),
    );
  const linked = new Set(links.map((row) => row.accountId));
  const manual = cashAccounts.filter((row) =>
    isManualCashBalanceAccount({ ...row, hasBankLink: linked.has(row.id) }),
  );
  const books = await loadCashWalletBooks(
    db,
    userIds,
    manual.map((row) => row.id),
  );
  return findMissingCashBalances(db, userIds, manual, books);
}
