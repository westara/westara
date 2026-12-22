import "server-only";

import { and, inArray } from "drizzle-orm";

import {
  cashAccountBalance,
  cashWalletLogbookEventValue,
  isManualCashBalanceAccount,
} from "@/lib/captain/accounts/cash-balance-shared";
import { notClearedHashedTwinClause } from "@/lib/captain/budget/budget-transactions-visibility";
import { bookingCashActualsBook } from "@/lib/captain/fleet/booking-cash-fleet-shared";
import { normalizeLedgerEventDate } from "@/lib/captain/ledger/stock-split-shared";
import type { CaptainDb } from "@/lib/db";
import { budgetTransactions, transactions } from "@/lib/db/domain-schema";
import { ledgerUserIdPredicate } from "@/lib/household/ledger-scope";

export { isManualCashBalanceAccount };

function num(value: string | number | null | undefined): number {
  if (value == null) return 0;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * The one Bargeld balance (EUR) per manual cash account: signed logbook
 * (cashAccountBalance) plus net budget bookings dated after the latest
 * opening_balance (a statement snapshot already contains earlier bookings).
 * Used by the Bargeld card, the fleet cash row (net worth, allocation) and
 * the Konten row, so all four show the same number.
 */
export async function loadCashWalletBalances(
  db: CaptainDb,
  userIds: readonly string[],
  accountIds: readonly string[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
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
      }));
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
        .filter((row) => !lastOpening || (row.date ?? "") > lastOpening),
    );
    out.set(
      id,
      Math.round((cashAccountBalance(events) + book.net) * 100) / 100,
    );
  }
  return out;
}
