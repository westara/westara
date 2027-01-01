/**
 * Verlauf for one Portemonnaie face. Logbook rows and wallet bookings follow
 * the same balance as the leather face. Payees stay on the server.
 */

import "server-only";

import { and, desc, eq, gte, inArray, or } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import {
  cashFaceBalance,
  cashFaceWallets,
} from "@/lib/captain/budget/budget-cash-members-shared";
import {
  buildCashArrivalTape,
  type CashArrivalBudgetRow,
  type CashArrivalEntry,
  type CashArrivalLogbookRow,
} from "@/lib/captain/budget/budget-cash-tape-shared";
import { loadCashOverview } from "@/lib/captain/budget/budget-cash-wallet";
import { isCashWithdrawalSplitSource } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { isPortemonnaieEnabledForUser } from "@/lib/captain/budget/portemonnaie-enabled";
import { revealBudgetTransactionRows } from "@/lib/captain/crypto/household-envelope";
import { normalizeLedgerEventDate } from "@/lib/captain/ledger/stock-split-shared";
import { cashWalletLinks } from "@/lib/db/cash-wallet-schema";
import { budgetTransactions, transactions } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

const SETTLED_LOOKBACK_DAYS = 365;

function num(value: string | number | null | undefined): number {
  if (value == null) return 0;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function isoDaysAgo(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function stamp(value: Date | string | null | undefined): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

export async function loadCashArrivalTape(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<CashArrivalEntry[]> {
  if (!(await isPortemonnaieEnabledForUser(actorUserId))) {
    throw new DomainError("NOT_FOUND", { httpStatus: 404 });
  }
  const overview = await loadCashOverview(actorUserId, personFilter);
  const memberUserId =
    personFilter.kind === "person" ? personFilter.userId : null;
  const face = cashFaceWallets(overview.wallets, memberUserId, actorUserId);
  if (face.length === 0) return [];
  const walletIds = face.map((row) => row.id);
  const balance = cashFaceBalance(face);
  const ledger = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  return withHouseholdLedgerDb(ledger, async (db) => {
    const userIds = ledger.filterUserIds;
    const [logbookRows, walletBookings, links] = await Promise.all([
      db
        .select({
          id: transactions.id,
          accountId: transactions.accountId,
          transactionType: transactions.transactionType,
          amountEur: transactions.amountEur,
          quantity: transactions.quantity,
          transactionDate: transactions.transactionDate,
          createdAt: transactions.createdAt,
          externalRef: transactions.externalRef,
          importHash: transactions.importHash,
        })
        .from(transactions)
        .where(
          and(
            ledgerUserIdPredicate(transactions.userId, userIds),
            inArray(transactions.accountId, walletIds),
          ),
        ),
      db
        .select({
          id: budgetTransactions.id,
          accountId: budgetTransactions.accountId,
          date: budgetTransactions.date,
          createdAt: budgetTransactions.createdAt,
          flow: budgetTransactions.flow,
          amount: budgetTransactions.amount,
          category: budgetTransactions.category,
          splitRole: budgetTransactions.splitRole,
          splitParentId: budgetTransactions.splitParentId,
        })
        .from(budgetTransactions)
        .where(
          and(
            ledgerUserIdPredicate(budgetTransactions.userId, userIds),
            inArray(budgetTransactions.accountId, walletIds),
          ),
        ),
      db
        .select({
          bankAccountId: cashWalletLinks.bankAccountId,
          walletAccountId: cashWalletLinks.walletAccountId,
          applyFrom: cashWalletLinks.applyFrom,
        })
        .from(cashWalletLinks)
        .where(
          and(
            ledgerUserIdPredicate(cashWalletLinks.userId, userIds),
            inArray(cashWalletLinks.walletAccountId, walletIds),
          ),
        ),
    ]);

    const logbook: CashArrivalLogbookRow[] = logbookRows.map((row) => ({
      id: row.id,
      accountId: row.accountId,
      date: normalizeLedgerEventDate(row.transactionDate),
      createdAt: stamp(row.createdAt),
      transactionType: row.transactionType,
      amountEur: num(row.amountEur),
      // Same reading as loadCashWalletBalances (opening signed by quantity).
      quantity: num(row.quantity),
      externalRef: row.externalRef,
      importHash: row.importHash,
    }));

    const budget: CashArrivalBudgetRow[] = walletBookings.map((row) => ({
      id: row.id,
      accountId: row.accountId,
      date: String(row.date),
      createdAt: stamp(row.createdAt),
      flow: row.flow,
      amount: num(row.amount),
      category: row.category,
      splitRole: row.splitRole,
      splitParentId: row.splitParentId,
    }));
    const seen = new Set(budget.map((row) => row.id));
    const addBudget = (row: CashArrivalBudgetRow) => {
      if (seen.has(row.id)) return;
      seen.add(row.id);
      budget.push(row);
    };

    const atmIds = logbook
      .map((row) => {
        const ref = row.externalRef?.trim() ?? "";
        if (!ref.toLowerCase().startsWith("atm:")) return "";
        return ref.slice(4);
      })
      .filter((id) => id.length > 0);
    if (atmIds.length > 0) {
      const linked = await db
        .select({
          id: budgetTransactions.id,
          accountId: budgetTransactions.accountId,
          date: budgetTransactions.date,
          createdAt: budgetTransactions.createdAt,
          flow: budgetTransactions.flow,
          amount: budgetTransactions.amount,
          category: budgetTransactions.category,
          splitRole: budgetTransactions.splitRole,
          splitParentId: budgetTransactions.splitParentId,
        })
        .from(budgetTransactions)
        .where(
          and(
            ledgerUserIdPredicate(budgetTransactions.userId, userIds),
            or(
              inArray(budgetTransactions.id, atmIds),
              inArray(budgetTransactions.splitParentId, atmIds),
            ),
          ),
        );
      for (const row of linked) {
        addBudget({
          id: row.id,
          accountId: row.accountId,
          date: String(row.date),
          createdAt: stamp(row.createdAt),
          flow: row.flow,
          amount: num(row.amount),
          category: row.category,
          splitRole: row.splitRole,
          splitParentId: row.splitParentId,
          atm: row.splitRole === "identity",
        });
      }
    }

    const bankIds = [...new Set(links.map((link) => link.bankAccountId))];
    if (bankIds.length > 0) {
      const raw = await db
        .select({
          id: budgetTransactions.id,
          userId: budgetTransactions.userId,
          accountId: budgetTransactions.accountId,
          date: budgetTransactions.date,
          createdAt: budgetTransactions.createdAt,
          flow: budgetTransactions.flow,
          amount: budgetTransactions.amount,
          category: budgetTransactions.category,
          splitRole: budgetTransactions.splitRole,
          splitParentId: budgetTransactions.splitParentId,
          payee: budgetTransactions.payee,
          bankPayee: budgetTransactions.bankPayee,
        })
        .from(budgetTransactions)
        .where(
          and(
            ledgerUserIdPredicate(budgetTransactions.userId, userIds),
            inArray(budgetTransactions.accountId, bankIds),
            eq(budgetTransactions.flow, "expense"),
            gte(budgetTransactions.date, isoDaysAgo(SETTLED_LOOKBACK_DAYS)),
          ),
        )
        .orderBy(desc(budgetTransactions.date))
        .limit(2000);
      const revealed = await revealBudgetTransactionRows(raw);
      const applyFrom = new Map(
        links.map((link) => [
          link.bankAccountId,
          String(link.applyFrom).slice(0, 10),
        ]),
      );
      const live = new Set(atmIds);
      const settledIds = revealed
        .filter((row) => {
          if (row.splitRole !== "identity" || !row.accountId) return false;
          if (live.has(row.id)) return false;
          const from = applyFrom.get(row.accountId);
          if (from && String(row.date).slice(0, 10) < from) return false;
          return isCashWithdrawalSplitSource(row.payee, row.bankPayee);
        })
        .map((row) => row.id);
      if (settledIds.length > 0) {
        const legs = await db
          .select({
            id: budgetTransactions.id,
            accountId: budgetTransactions.accountId,
            date: budgetTransactions.date,
            createdAt: budgetTransactions.createdAt,
            flow: budgetTransactions.flow,
            amount: budgetTransactions.amount,
            category: budgetTransactions.category,
            splitRole: budgetTransactions.splitRole,
            splitParentId: budgetTransactions.splitParentId,
          })
          .from(budgetTransactions)
          .where(
            and(
              ledgerUserIdPredicate(budgetTransactions.userId, userIds),
              or(
                inArray(budgetTransactions.id, settledIds),
                inArray(budgetTransactions.splitParentId, settledIds),
              ),
            ),
          );
        for (const row of legs) {
          addBudget({
            id: row.id,
            accountId: row.accountId,
            date: String(row.date),
            createdAt: stamp(row.createdAt),
            flow: row.flow,
            amount: num(row.amount),
            category: row.category,
            splitRole: row.splitRole,
            splitParentId: row.splitParentId,
            atm: settledIds.includes(row.id),
          });
        }
      }
    }

    return buildCashArrivalTape({
      balance,
      walletAccountIds: walletIds,
      logbook,
      budget,
    });
  });
}
