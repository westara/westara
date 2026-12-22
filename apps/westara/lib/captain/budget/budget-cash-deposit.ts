/**
 * Portemonnaie S4 item 6 (flag on): book an Offen Giro deposit against one of
 * the viewer's wallets. Wallet −amount (logbook transfer_out, ref
 * cash-deposit:<id>); the Giro credit becomes a Kontentransfer (not income).
 */

import "server-only";

import { and, eq } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { loadCashWalletBalances } from "@/lib/captain/accounts/cash-wallet-balance";
import {
  cashDepositLogbookExternalRef,
  cashDepositOverspend,
} from "@/lib/captain/budget/budget-cash-deposit-shared";
import { loadCashOverview } from "@/lib/captain/budget/budget-cash-wallet";
import { refreshWalletHoldingWithDb } from "@/lib/captain/budget/budget-cash-wallet-holdings";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import { isPortemonnaieEnabledForUser } from "@/lib/captain/budget/portemonnaie-enabled";
import { defaultSymbolForAccountType } from "@/lib/captain/pricing/instrument-identity-shared";
import {
  finalizeLogbookAccountSymbols,
  insertLogbookTransactionInDb,
} from "@/lib/captain/reports/logbook-transactions-write";
import { withUserDb } from "@/lib/db";
import {
  accounts,
  budgetTransactions,
  transactions,
} from "@/lib/db/domain-schema";

export async function bookCashDeposit(
  userId: string,
  input: {
    budgetTransactionId: string;
    walletAccountId: string;
    allowNegative?: boolean;
  },
): Promise<{ balance: number }> {
  if (!(await isPortemonnaieEnabledForUser(userId))) {
    throw new DomainError("NOT_FOUND", { httpStatus: 404 });
  }
  const overview = await loadCashOverview(userId, { kind: "me" });
  const item = overview.deposits?.open.find(
    (row) => row.budgetTransactionId === input.budgetTransactionId,
  );
  const wallet = overview.wallets.find(
    (row) => row.id === input.walletAccountId && row.userId === userId,
  );
  if (!item || !wallet) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
  const externalRef = cashDepositLogbookExternalRef(item.budgetTransactionId);
  let booked = false;
  let balance = wallet.balance;
  await withUserDb(userId, async (db) => {
    // Lock the wallet first, then the Giro, so two different deposits on
    // one wallet cannot both pass a stale overspend check.
    const [walletRow] = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(eq(accounts.id, wallet.id), eq(accounts.userId, userId)))
      .for("update");
    if (!walletRow) return;
    const [giro] = await db
      .select({
        id: budgetTransactions.id,
        amount: budgetTransactions.amount,
        date: budgetTransactions.date,
        flow: budgetTransactions.flow,
      })
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.id, item.budgetTransactionId),
          eq(budgetTransactions.userId, userId),
        ),
      )
      .for("update");
    if (giro?.flow !== "income") return;
    const [already] = await db
      .select({ id: transactions.id })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.externalRef, externalRef),
        ),
      );
    if (already) return;
    const amount = Math.abs(Number(giro.amount));
    const current =
      (await loadCashWalletBalances(db, [userId], [wallet.id])).get(
        wallet.id,
      ) ?? 0;
    // allowNegative stays on the payload so an older client does not 400.
    // A Portemonnaie cannot be booked below zero.
    if (cashDepositOverspend(current, amount) != null) {
      throw new DomainError("CASH_DEPOSIT_OVERSPEND", { httpStatus: 409 });
    }
    booked = true;
    const date = String(giro.date).slice(0, 10);
    await insertLogbookTransactionInDb(db, userId, {
      accountId: wallet.id,
      symbol: defaultSymbolForAccountType("bank_cash", "EUR"),
      name: "Einzahlung",
      transactionType: "transfer_out",
      transactionDate: date,
      quantity: amount,
      amountEur: amount,
      currency: "EUR",
      externalRef,
      deferSideEffects: true,
    });
    await db
      .update(budgetTransactions)
      .set({
        category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(budgetTransactions.id, item.budgetTransactionId),
          eq(budgetTransactions.userId, userId),
        ),
      );
    await finalizeLogbookAccountSymbols(db, userId, [
      { accountId: wallet.id, symbol: "EUR" },
    ]);
    await refreshWalletHoldingWithDb(db, userId, wallet.id);
    balance =
      (await loadCashWalletBalances(db, [userId], [wallet.id])).get(
        wallet.id,
      ) ?? 0;
  });
  if (!booked) {
    throw new DomainError("CASH_DEPOSIT_ALREADY_BOOKED", { httpStatus: 409 });
  }
  return { balance: Math.round(balance * 100) / 100 };
}
