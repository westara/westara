import "server-only";

import { and, eq, gte } from "drizzle-orm";
import { loadMissingCashBalances } from "@/lib/captain/accounts/cash-wallet-balance";
import { bridgeNetWorthTodayYmd } from "@/lib/captain/bridge/family-wealth-shared";
import {
  bridgeCashHistoryStartYmd,
  type HouseholdCashBooking,
  type HouseholdCashFlowDay,
  householdCashFlowDays,
} from "@/lib/captain/bridge/household-cash-history-shared";
import { notClearedHashedTwinClause } from "@/lib/captain/budget/budget-transactions-visibility";
import { accounts, budgetTransactions } from "@/lib/db/domain-schema";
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

function isoDay(value: string | Date): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

/**
 * Signed bank-cash days for the year before today. Cleared hashed twins
 * (reconcile drop sides) are left out like everywhere else
 * (budget-transactions-visibility.ts); their kept partner carries the cash.
 * An account without a balance is not in today's total, so its bookings must
 * not bend the path that leads there.
 * Split, account and transfer rules live in `householdCashFlowDays`.
 */
export async function loadHouseholdCashFlowDays(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
  todayYmd: string = bridgeNetWorthTodayYmd(),
): Promise<HouseholdCashFlowDay[]> {
  const from = bridgeCashHistoryStartYmd(todayYmd);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];

  const rows = await withHouseholdLedgerDb(scope, async (db) => {
    const noBalance = await loadMissingCashBalances(db, scope.filterUserIds);
    const booked = await db
      .select({
        accountId: budgetTransactions.accountId,
        date: budgetTransactions.date,
        amount: budgetTransactions.amount,
        flow: budgetTransactions.flow,
        category: budgetTransactions.category,
        transferPairId: budgetTransactions.transferPairId,
        splitRole: budgetTransactions.splitRole,
        accountType: accounts.accountType,
      })
      .from(budgetTransactions)
      .innerJoin(accounts, eq(accounts.id, budgetTransactions.accountId))
      .where(
        and(
          ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
          gte(budgetTransactions.date, from),
          notClearedHashedTwinClause(),
        ),
      );
    return booked.filter(
      (row) => row.accountId == null || !noBalance.has(row.accountId),
    );
  });

  const bookings: HouseholdCashBooking[] = [];
  for (const row of rows) {
    const amount = num(row.amount);
    if (amount == null) continue;
    bookings.push({
      date: isoDay(row.date),
      amount,
      flow: row.flow,
      category: row.category,
      transferPairId: row.transferPairId,
      splitRole: row.splitRole,
      accountType: row.accountType,
    });
  }
  return householdCashFlowDays(bookings);
}
