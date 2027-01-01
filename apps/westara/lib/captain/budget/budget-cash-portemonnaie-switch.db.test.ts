/**
 * Switch the flagged EUR tin. Bookings stay. A Giro link follows from today.
 * Already the tin: apply-from is not moved. Skips when DATABASE_URL is unset.
 */
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { switchCashPortemonnaie } from "@/lib/captain/budget/budget-cash-portemonnaie-switch";
import { berlinCashToday } from "@/lib/captain/budget/budget-cash-wallet-shared";
import { withUserDb } from "@/lib/db";
import { cashWalletLinks } from "@/lib/db/cash-wallet-schema";
import { accounts, budgetTransactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("switch the flagged cash tin", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  it("moves the flag and the Giro link from today, and leaves the booking", async () => {
    const captain = await registerEphemeralCaptain("cash-switch");
    userIds.push(captain.id);
    const stamp = Date.now();
    const tinId = await createBankCashAccount(
      captain.id,
      `switch-tin-${stamp}`,
      {
        name: "cash beetle",
        isPortemonnaie: true,
      },
    );
    const nextId = await createBankCashAccount(
      captain.id,
      `switch-next-${stamp}`,
      {
        name: "Petty Cash",
      },
    );
    const giroId = await createBankCashAccount(
      captain.id,
      `switch-giro-${stamp}`,
      {
        name: "Vitest Giro",
      },
    );
    const oldBookId = await createBankCashAccount(
      captain.id,
      `switch-book-${stamp}`,
      { name: "MB Revolut 5518" },
    );
    const bookingId = await withUserDb(captain.id, async (db) => {
      await db.insert(cashWalletLinks).values({
        userId: captain.id,
        bankAccountId: giroId,
        walletAccountId: oldBookId,
        applyFrom: "2026-10-16",
        walletCreated: false,
      });
      const [booking] = await db
        .insert(budgetTransactions)
        .values({
          userId: captain.id,
          accountId: oldBookId,
          date: "2026-10-18",
          payee: "Stay",
          amount: "12.00",
          flow: "expense",
          category: "Groceries",
        })
        .returning({ id: budgetTransactions.id });
      return booking?.id ?? "";
    });

    await withUserDb(captain.id, (db) =>
      db
        .update(accounts)
        .set({ savingsAccount: true })
        .where(eq(accounts.id, nextId)),
    );

    await switchCashPortemonnaie(captain.id, nextId);

    const today = berlinCashToday();
    await withUserDb(captain.id, async (db) => {
      const flags = await db
        .select({
          id: accounts.id,
          isPortemonnaie: accounts.isPortemonnaie,
          savingsAccount: accounts.savingsAccount,
        })
        .from(accounts)
        .where(eq(accounts.userId, captain.id));
      // Cash in a wallet is not saved money.
      expect(flags.find((row) => row.id === nextId)?.savingsAccount).toBe(
        false,
      );
      expect(flags.find((row) => row.id === tinId)?.isPortemonnaie).toBe(false);
      expect(flags.find((row) => row.id === nextId)?.isPortemonnaie).toBe(true);
      const [link] = await db
        .select({
          walletAccountId: cashWalletLinks.walletAccountId,
          applyFrom: cashWalletLinks.applyFrom,
        })
        .from(cashWalletLinks)
        .where(eq(cashWalletLinks.userId, captain.id));
      expect(link?.walletAccountId).toBe(nextId);
      expect(String(link?.applyFrom).slice(0, 10)).toBe(today);
      const [booking] = await db
        .select({ accountId: budgetTransactions.accountId })
        .from(budgetTransactions)
        .where(eq(budgetTransactions.id, bookingId));
      expect(booking?.accountId).toBe(oldBookId);
    });
  });

  it("leaves apply-from alone when the account is already the tin", async () => {
    const captain = await registerEphemeralCaptain("cash-switch-same");
    userIds.push(captain.id);
    const stamp = Date.now();
    const tinId = await createBankCashAccount(captain.id, `same-tin-${stamp}`, {
      name: "Petty Cash",
      isPortemonnaie: true,
    });
    const giroId = await createBankCashAccount(
      captain.id,
      `same-giro-${stamp}`,
      {
        name: "Vitest Giro",
      },
    );
    await withUserDb(captain.id, (db) =>
      db.insert(cashWalletLinks).values({
        userId: captain.id,
        bankAccountId: giroId,
        walletAccountId: tinId,
        applyFrom: "2026-10-01",
      }),
    );

    await switchCashPortemonnaie(captain.id, tinId);

    await withUserDb(captain.id, async (db) => {
      const [link] = await db
        .select({ applyFrom: cashWalletLinks.applyFrom })
        .from(cashWalletLinks)
        .where(eq(cashWalletLinks.userId, captain.id));
      expect(String(link?.applyFrom).slice(0, 10)).toBe("2026-10-01");
    });
  });

  it("refuses a Giro title and keeps the current tin", async () => {
    const captain = await registerEphemeralCaptain("cash-switch-giro");
    userIds.push(captain.id);
    const stamp = Date.now();
    const tinId = await createBankCashAccount(captain.id, `keep-tin-${stamp}`, {
      name: "cash beetle",
      isPortemonnaie: true,
    });
    const giroId = await createBankCashAccount(
      captain.id,
      `keep-giro-${stamp}`,
      {
        name: "Vitest Giro",
      },
    );

    await expect(
      switchCashPortemonnaie(captain.id, giroId),
    ).rejects.toMatchObject({ code: "PORTEMONNAIE_NOT_CASH" });

    await withUserDb(captain.id, async (db) => {
      const [flag] = await db
        .select({ isPortemonnaie: accounts.isPortemonnaie })
        .from(accounts)
        .where(eq(accounts.id, tinId));
      expect(flag?.isPortemonnaie).toBe(true);
    });
  });
});
