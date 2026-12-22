/**
 * A Portemonnaie spend must measure the stand under a row lock, and the
 * floor must hold for every wallet on the member's face — not just the one
 * the wallet leg happens to write to. Two spends that run at the same time
 * must not both pass the overspend check.
 *
 * Skips when DATABASE_URL is unset. Synthetic captain only.
 */
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { loadCashWalletBalances } from "@/lib/captain/accounts/cash-wallet-balance";
import { spendCashFromWallet } from "@/lib/captain/budget/budget-cash-spend";
import { withUserDb } from "@/lib/db";
import { cashWalletLinks } from "@/lib/db/cash-wallet-schema";
import { accounts, budgetTransactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("Portemonnaie spend floor", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  it("refuses a spend above the stand and leaves the wallet untouched", async () => {
    const captain = await registerEphemeralCaptain("cash-spend-floor");
    userIds.push(captain.id);
    const stamp = Date.now();
    const walletId = await createBankCashAccount(
      captain.id,
      `spend-wallet-${stamp}`,
      { name: "Vitest Portemonnaie", isPortemonnaie: true },
    );

    // A deposit puts 20.00 into the tin.
    await withUserDb(captain.id, async (db) => {
      await db.insert(budgetTransactions).values({
        userId: captain.id,
        date: "2026-10-01",
        payee: "Vitest ATM",
        amount: "20.00",
        flow: "income",
        category: "Other",
        accountId: walletId,
      });
    });

    const before = await withUserDb(captain.id, async (db) => {
      const balances = await loadCashWalletBalances(
        db,
        [captain.id],
        [walletId],
      );
      return balances.get(walletId) ?? 0;
    });
    expect(before).toBe(20);

    await expect(
      spendCashFromWallet(
        captain.id,
        {
          amount: 25,
          category: "Groceries",
          date: "2026-10-02",
        },
        { kind: "me" },
      ),
    ).rejects.toThrow();

    const after = await withUserDb(captain.id, async (db) => {
      const balances = await loadCashWalletBalances(
        db,
        [captain.id],
        [walletId],
      );
      return balances.get(walletId) ?? 0;
    });
    expect(after).toBe(20);
  });

  it("books a spend inside the stand and lowers the wallet", async () => {
    const captain = await registerEphemeralCaptain("cash-spend-book");
    userIds.push(captain.id);
    const stamp = Date.now();
    const walletId = await createBankCashAccount(
      captain.id,
      `spend-book-wallet-${stamp}`,
      { name: "Vitest Portemonnaie", isPortemonnaie: true },
    );

    await withUserDb(captain.id, async (db) => {
      await db.insert(budgetTransactions).values({
        userId: captain.id,
        date: "2026-10-01",
        payee: "Vitest ATM",
        amount: "20.00",
        flow: "income",
        category: "Other",
        accountId: walletId,
      });
    });

    const result = await spendCashFromWallet(
      captain.id,
      {
        amount: 8,
        category: "Groceries",
        date: "2026-10-02",
      },
      { kind: "me" },
    );
    expect(result.walletExpense).toBe(8);
    expect(result.slips).toBe(0);

    const after = await withUserDb(captain.id, async (db) => {
      const balances = await loadCashWalletBalances(
        db,
        [captain.id],
        [walletId],
      );
      return balances.get(walletId) ?? 0;
    });
    expect(after).toBe(12);
  });

  it("measures the tin again after waiting for the wallet lock", async () => {
    // Another writer empties the tin while this spend waits for the wallet
    // lock. The spend must measure the tin again under the lock and refuse,
    // not book against the stand it read before the wait.
    const captain = await registerEphemeralCaptain("cash-spend-wait");
    userIds.push(captain.id);
    const stamp = Date.now();
    const walletId = await createBankCashAccount(
      captain.id,
      `spend-wait-wallet-${stamp}`,
      { name: "Vitest Portemonnaie", isPortemonnaie: true },
    );

    await withUserDb(captain.id, async (db) => {
      await db.insert(budgetTransactions).values({
        userId: captain.id,
        date: "2026-10-01",
        payee: "Vitest ATM",
        amount: "20.00",
        flow: "income",
        category: "Other",
        accountId: walletId,
      });
    });

    // The other writer holds the wallet lock and empties the tin.
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const other = withUserDb(captain.id, async (db) => {
      await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.id, walletId))
        .for("update");
      await db.insert(budgetTransactions).values({
        userId: captain.id,
        date: "2026-10-02",
        payee: "Vitest Einkauf",
        amount: "18.00",
        flow: "expense",
        category: "Groceries",
        accountId: walletId,
      });
      await held;
    });

    // The spend starts while the lock is held: it reads the stand (20) and
    // then waits for the lock.
    const spending = spendCashFromWallet(
      captain.id,
      { amount: 18, category: "Groceries", date: "2026-10-03" },
      { kind: "me" },
    );
    await new Promise((resolve) => setTimeout(resolve, 250));
    release();
    await other;

    await expect(spending).rejects.toThrow();

    const after = await withUserDb(captain.id, async (db) => {
      const balances = await loadCashWalletBalances(
        db,
        [captain.id],
        [walletId],
      );
      return balances.get(walletId) ?? 0;
    });
    expect(after).toBe(2);
  });

  it("keeps every wallet on the face out of the red", async () => {
    // The ceiling is the sum of the face; the floor is per account. A second
    // wallet on the face must not be driven below zero while the first one
    // still has money.
    const captain = await registerEphemeralCaptain("cash-spend-face");
    userIds.push(captain.id);
    const stamp = Date.now();
    const portemonnaieId = await createBankCashAccount(
      captain.id,
      `spend-face-pm-${stamp}`,
      { name: "Vitest Portemonnaie", isPortemonnaie: true },
    );
    const linkedId = await createBankCashAccount(
      captain.id,
      `spend-face-linked-${stamp}`,
      { name: "Vitest Verknuepftes Portemonnaie" },
    );
    const bankId = await createBankCashAccount(
      captain.id,
      `spend-face-bank-${stamp}`,
      { name: "Vitest Bank" },
    );

    await withUserDb(captain.id, async (db) => {
      await db.insert(cashWalletLinks).values({
        userId: captain.id,
        bankAccountId: bankId,
        walletAccountId: linkedId,
        applyFrom: "2026-01-01",
      });
    });

    await withUserDb(captain.id, async (db) => {
      await db.insert(budgetTransactions).values([
        {
          userId: captain.id,
          date: "2026-10-01",
          payee: "Vitest ATM",
          amount: "10.00",
          flow: "income",
          category: "Other",
          accountId: linkedId,
        },
        {
          userId: captain.id,
          date: "2026-10-01",
          payee: "Vitest ATM",
          amount: "10.00",
          flow: "income",
          category: "Other",
          accountId: portemonnaieId,
        },
      ]);
    });

    // A 20 spend fits the face but not either wallet. The floor refuses it.
    await expect(
      spendCashFromWallet(
        captain.id,
        { amount: 20, category: "Groceries", date: "2026-10-03" },
        { kind: "me" },
      ),
    ).rejects.toThrow();

    const balancesAfter = await withUserDb(captain.id, async (db) => {
      const map = await loadCashWalletBalances(
        db,
        [captain.id],
        [linkedId, portemonnaieId],
      );
      return {
        linked: map.get(linkedId) ?? 0,
        pm: map.get(portemonnaieId) ?? 0,
      };
    });
    expect(balancesAfter.linked).toBe(10);
    expect(balancesAfter.pm).toBe(10);
  });
});
