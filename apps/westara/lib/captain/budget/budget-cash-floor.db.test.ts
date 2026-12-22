/**
 * A linked manual EUR Portemonnaie is the wallet the card shows, even when
 * is_portemonnaie is still false. An Ausgaben write that leaves it below
 * zero rolls back. A Giro title and an unlinked cash book stay unguarded.
 * Skips when DATABASE_URL is unset. Synthetic captain only.
 */
import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { loadCashWalletBalances } from "@/lib/captain/accounts/cash-wallet-balance";
import { createBudgetTransaction } from "@/lib/captain/budget/budget-transactions";
import { withUserDb } from "@/lib/db";
import { cashWalletLinks } from "@/lib/db/cash-wallet-schema";
import { accounts, budgetTransactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("linked Portemonnaie floor", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  it("refuses an Ausgaben booking that takes a linked unflagged wallet below zero", async () => {
    const captain = await registerEphemeralCaptain("cash-floor-link");
    userIds.push(captain.id);
    const stamp = Date.now();
    const bankId = await createBankCashAccount(
      captain.id,
      `floor-bank-${stamp}`,
      { name: "Vitest Bank" },
    );
    const walletId = await createBankCashAccount(
      captain.id,
      `floor-wallet-${stamp}`,
      { name: "Vitest Portemonnaie" },
    );
    const notesId = await createBankCashAccount(
      captain.id,
      `floor-notes-${stamp}`,
      { name: "Vitest Notes" },
    );
    const giroId = await createBankCashAccount(
      captain.id,
      `floor-giro-${stamp}`,
      { name: "Vitest Giro" },
    );
    const giroBankId = await createBankCashAccount(
      captain.id,
      `floor-giro-bank-${stamp}`,
      { name: "Vitest Source" },
    );

    await withUserDb(captain.id, async (db) => {
      await db.insert(cashWalletLinks).values([
        {
          userId: captain.id,
          bankAccountId: bankId,
          walletAccountId: walletId,
          applyFrom: "2026-10-16",
        },
        {
          userId: captain.id,
          bankAccountId: giroBankId,
          walletAccountId: giroId,
          applyFrom: "2026-10-16",
        },
      ]);
      const [flag] = await db
        .select({ isPortemonnaie: accounts.isPortemonnaie })
        .from(accounts)
        .where(eq(accounts.id, walletId));
      expect(flag?.isPortemonnaie).toBe(false);
    });

    const expense = (
      accountId: string,
      amount: number,
      flow: "expense" | "income" = "expense",
    ) =>
      createBudgetTransaction(captain.id, {
        date: "2026-10-19",
        payee: "Floor",
        amount,
        flow,
        category: flow === "income" ? "Salary — Full-time" : "Groceries",
        accountId,
      });

    await expect(expense(walletId, 50)).rejects.toMatchObject({
      code: "PORTEMONNAIE_NON_NEGATIVE",
    });
    await expect(walletBalance(captain.id, walletId)).resolves.toBe(0);

    await expense(walletId, 30, "income");
    await expense(walletId, 10);
    await expect(expense(walletId, 25)).rejects.toMatchObject({
      code: "PORTEMONNAIE_NON_NEGATIVE",
    });
    await expect(walletBalance(captain.id, walletId)).resolves.toBe(20);

    await expense(notesId, 40);
    await expense(giroId, 40);
    const openBooks = await withUserDb(captain.id, (db) =>
      db
        .select({ accountId: budgetTransactions.accountId })
        .from(budgetTransactions)
        .where(
          and(
            eq(budgetTransactions.userId, captain.id),
            eq(budgetTransactions.flow, "expense"),
          ),
        ),
    );
    expect(openBooks.map((row) => row.accountId).sort()).toEqual(
      [giroId, notesId, walletId].sort(),
    );
  }, 60_000);
});

function walletBalance(userId: string, walletId: string): Promise<number> {
  return withUserDb(userId, async (db) => {
    const balances = await loadCashWalletBalances(db, [userId], [walletId]);
    return balances.get(walletId) ?? 0;
  });
}
