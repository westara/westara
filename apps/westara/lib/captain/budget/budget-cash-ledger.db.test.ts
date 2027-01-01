/**
 * The Portemonnaie split on real Postgres: its opening and hand-typed rows are
 * corrected on /cash, and Activity neither lists nor writes them.
 * Skips when DATABASE_URL is unset. Synthetic captain only.
 */
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (load: unknown) => load,
}));

import { updateAccountSettings } from "@/lib/captain/accounts/accounts-settings-write";
import { loadCashWalletBalances } from "@/lib/captain/accounts/cash-wallet-balance";
import {
  addCashOpening,
  deleteCashLedgerEntry,
  updateCashLedgerEntry,
} from "@/lib/captain/budget/budget-cash-ledger";
import { createCashWalletLink } from "@/lib/captain/budget/budget-cash-wallet";
import { berlinCashToday } from "@/lib/captain/budget/budget-cash-wallet-shared";
import { syncWithdrawalDepositToBooking } from "@/lib/captain/budget/budget-cash-withdrawal-booking";
import {
  getLogbookRowById,
  getLogbookRowsPaginated,
} from "@/lib/captain/reports/logbook";
import {
  createLogbookTransaction,
  deleteLogbookTransaction,
  updateLogbookTransaction,
} from "@/lib/captain/reports/logbook-transactions";
import { bulkDeleteLogbookTransactions } from "@/lib/captain/reports/logbook-transactions-bulk";
import { withUserDb } from "@/lib/db";
import { budgetTransactions, transactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("Portemonnaie ledger", () => {
  const userIds: string[] = [];
  let userId = "";
  let walletId = "";
  let giroId = "";

  beforeAll(async () => {
    const captain = await registerEphemeralCaptain("cash-ledger");
    userId = captain.id;
    userIds.push(userId);
    walletId = await createBankCashAccount(userId, `wallet-${Date.now()}`, {
      name: "Portemonnaie",
      isPortemonnaie: true,
    });
    giroId = await createBankCashAccount(userId, `giro-${Date.now()}`, {
      name: "SYNTH Giro",
    });
  }, 60_000);

  afterAll(async () => {
    for (const id of userIds) await deleteTestUser(id);
  });

  const balance = async () =>
    (
      await withUserDb(userId, (db) =>
        loadCashWalletBalances(db, [userId], [walletId]),
      )
    ).get(walletId);

  const walletRows = () =>
    withUserDb(userId, (db) =>
      db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, walletId),
          ),
        ),
    );

  const typedRow = async (
    type: "transfer_in" | "transfer_out",
    amount: string,
    ref?: string,
  ) => {
    const [row] = await withUserDb(userId, (db) =>
      db
        .insert(transactions)
        .values({
          userId,
          accountId: walletId,
          symbol: "EUR",
          transactionType: type,
          quantity: amount,
          price: "1",
          amount,
          amountEur: amount,
          currency: "EUR",
          transactionDate: "2026-02-10",
          ...(ref ? { externalRef: ref } : {}),
        })
        .returning({ id: transactions.id }),
    );
    return row?.id ?? "";
  };

  const draft = (accountId: string) => ({
    accountId,
    symbol: "EUR",
    name: "Bargeld",
    transactionType: "transfer_in" as const,
    transactionDate: "2026-02-11",
    quantity: 10,
    price: 1,
    amountEur: 10,
    currency: "EUR",
    fee: 0,
    tax: 0,
    exchange: null,
    notes: null,
  });

  it("adds one opening, refuses a second, and edits it", async () => {
    await addCashOpening(userId, {
      walletAccountId: walletId,
      amount: 120.5,
      date: "2026-02-01",
    });
    expect(await balance()).toBe(120.5);
    await expect(
      addCashOpening(userId, {
        walletAccountId: walletId,
        amount: 5,
        date: "2026-02-02",
      }),
    ).rejects.toMatchObject({ code: "CASH_OPENING_EXISTS" });

    const [opening] = await walletRows();
    await updateCashLedgerEntry(userId, {
      entryId: opening?.id ?? "",
      amount: 80.05,
      date: "2026-02-01",
    });
    expect(await balance()).toBe(80.05);
    await expect(
      deleteCashLedgerEntry(userId, opening?.id ?? ""),
    ).rejects.toMatchObject({ code: "CASH_ENTRY_LOCKED" });
  }, 60_000);

  it("refuses a future day, a bank account, and a negative amount", async () => {
    await expect(
      addCashOpening(userId, {
        walletAccountId: walletId,
        amount: 5,
        date: "2999-01-01",
      }),
    ).rejects.toMatchObject({ code: "CASH_DATE_IN_FUTURE" });
    await expect(
      addCashOpening(userId, {
        walletAccountId: giroId,
        amount: 5,
        date: "2026-02-01",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      addCashOpening(userId, {
        walletAccountId: walletId,
        amount: -5,
        date: "2026-02-01",
      }),
    ).rejects.toMatchObject({ code: "INVALID_AMOUNT" });
  }, 60_000);

  it("edits and deletes a typed movement, not a withdrawal", async () => {
    const typed = await typedRow("transfer_in", "20");
    await updateCashLedgerEntry(userId, {
      entryId: typed,
      amount: 30,
      date: "2026-02-12",
    });
    expect(await balance()).toBe(110.05);
    await deleteCashLedgerEntry(userId, typed);
    expect(await balance()).toBe(80.05);

    const linked = await typedRow("transfer_in", "50", "atm:synthetic-1");
    await expect(
      updateCashLedgerEntry(userId, {
        entryId: linked,
        amount: 1,
        date: "2026-02-10",
      }),
    ).rejects.toMatchObject({ code: "CASH_ENTRY_LOCKED" });
    await expect(deleteCashLedgerEntry(userId, linked)).rejects.toMatchObject({
      code: "CASH_ENTRY_LOCKED",
    });
  }, 60_000);

  it("does not let a correction push the wallet below zero", async () => {
    const out = await typedRow("transfer_out", "60");
    const opening = (await walletRows()).find(
      (row) => row.transactionType === "opening_balance",
    );
    const before = await balance();
    // 50 arrived with the withdrawal above, so 5 + 50 does not cover 60.
    await expect(
      updateCashLedgerEntry(userId, {
        entryId: opening?.id ?? "",
        amount: 5,
        date: "2026-02-01",
      }),
    ).rejects.toMatchObject({ code: "PORTEMONNAIE_NON_NEGATIVE" });
    expect(await balance()).toBe(before);
    await deleteCashLedgerEntry(userId, out);
  }, 60_000);

  it("keeps the opening before the first entry", async () => {
    const opening = (await walletRows()).find(
      (row) => row.transactionType === "opening_balance",
    );
    const before = await balance();
    // The withdrawal above arrived on 10 February.
    await expect(
      updateCashLedgerEntry(userId, {
        entryId: opening?.id ?? "",
        amount: 80.05,
        date: "2026-02-10",
      }),
    ).rejects.toMatchObject({ code: "CASH_OPENING_AFTER_MOVEMENT" });
    expect(await balance()).toBe(before);
  }, 60_000);

  it("removes a row from a file, but never rewrites it", async () => {
    const before = await balance();
    const imported = await typedRow("transfer_in", "7");
    await withUserDb(userId, (db) =>
      db
        .update(transactions)
        .set({ importHash: `synthetic-${Date.now()}` })
        .where(eq(transactions.id, imported)),
    );
    await expect(
      updateCashLedgerEntry(userId, {
        entryId: imported,
        amount: 1,
        date: "2026-02-10",
      }),
    ).rejects.toMatchObject({ code: "CASH_ENTRY_LOCKED" });
    await deleteCashLedgerEntry(userId, imported);
    expect(await balance()).toBe(before);
  }, 60_000);

  it("follows the booking when a rule is undone and applied again", async () => {
    const before = (await balance()) ?? 0;
    const [booking] = await withUserDb(userId, (db) =>
      db
        .insert(budgetTransactions)
        .values({
          userId,
          accountId: giroId,
          date: berlinCashToday(),
          payee: "Sparkasse",
          bankPayee: "Bargeldauszahlung GA 12345678",
          amount: "40.00",
          flow: "expense",
          category: "Account transfer",
        })
        .returning({ id: budgetTransactions.id }),
    );
    const id = booking?.id ?? "";
    await createCashWalletLink(
      userId,
      { bankAccountId: giroId },
      { kind: "me" },
    );
    const book = (category: string) =>
      withUserDb(userId, (db) =>
        db
          .update(budgetTransactions)
          .set({ category })
          .where(eq(budgetTransactions.id, id)),
      );
    const deposit = async () =>
      (await walletRows()).find((row) => row.externalRef === `atm:${id}`);

    await syncWithdrawalDepositToBooking(userId, id);
    await syncWithdrawalDepositToBooking(userId, id);
    expect(await balance()).toBe(before + 40);
    await expect(
      deleteCashLedgerEntry(userId, (await deposit())?.id ?? ""),
    ).rejects.toMatchObject({ code: "CASH_ENTRY_LOCKED" });

    await book("Groceries");
    await syncWithdrawalDepositToBooking(userId, id);
    expect(await balance()).toBe(before);
    expect(await deposit()).toBeUndefined();

    // A deposit whose booking is deleted afterwards can still be taken out.
    await book("Account transfer");
    await syncWithdrawalDepositToBooking(userId, id);
    await withUserDb(userId, (db) =>
      db.delete(budgetTransactions).where(eq(budgetTransactions.id, id)),
    );
    await deleteCashLedgerEntry(userId, (await deposit())?.id ?? "");
    expect(await balance()).toBe(before);
  }, 60_000);

  it("refuses the name of a bank account", async () => {
    await expect(
      updateAccountSettings(userId, walletId, { name: "Girokonto" }),
    ).rejects.toMatchObject({ code: "PORTEMONNAIE_NOT_CASH" });
  }, 60_000);

  it("keeps another captain out", async () => {
    const other = await registerEphemeralCaptain("cash-ledger-other");
    userIds.push(other.id);
    const [row] = await walletRows();
    await expect(
      updateCashLedgerEntry(other.id, {
        entryId: row?.id ?? "",
        amount: 1,
        date: "2026-02-01",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  }, 60_000);

  it("is neither listed nor written in Activity", async () => {
    const giroRow = await createLogbookTransaction(userId, draft(giroId));
    const [row] = await walletRows();
    const id = row?.id ?? "";

    const list = await getLogbookRowsPaginated(userId, {
      accountIds: [walletId, giroId],
    });
    expect(list.rows.map((entry) => entry.accountId)).toEqual([giroId]);
    expect(await getLogbookRowById(userId, id)).toBeNull();

    const blocked = { code: "PORTEMONNAIE_USE_CASH_PAGE" };
    await expect(
      createLogbookTransaction(userId, draft(walletId)),
    ).rejects.toMatchObject(blocked);
    await expect(
      updateLogbookTransaction(userId, id, { notes: "x" }),
    ).rejects.toMatchObject(blocked);
    await expect(
      updateLogbookTransaction(userId, giroRow.id, { accountId: walletId }),
    ).rejects.toMatchObject(blocked);
    await expect(deleteLogbookTransaction(userId, id)).rejects.toMatchObject(
      blocked,
    );
    const before = (await walletRows()).length;
    await expect(
      bulkDeleteLogbookTransactions(userId, [giroRow.id, id]),
    ).rejects.toMatchObject(blocked);
    expect((await walletRows()).length).toBe(before);
    expect(await getLogbookRowById(userId, giroRow.id)).not.toBeNull();
  }, 60_000);
});
