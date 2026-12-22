/**
 * Integration: Portemonnaie S4 D2 deposits on a real DB (flag on).
 * Skips when DATABASE_URL is unset. Synthetic captains only.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidateTag: () => undefined,
  revalidatePath: () => undefined,
  unstable_cache: (fn: unknown) => fn,
}));

vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
}));

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

/** Same calendar day as the wallet link's applyFrom (Europe/Berlin), not UTC. */
function berlinToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(
    new Date(),
  );
}

async function seedSlip(userId: string, accountId: string, amount: number) {
  const { withUserDb } = await import("@/lib/db");
  const { budgetTransactions } = await import("@/lib/db/domain-schema");
  const [row] = await withUserDb(userId, (db) =>
    db
      .insert(budgetTransactions)
      .values({
        userId,
        accountId,
        date: berlinToday(),
        payee: "Sparkasse",
        bankPayee: "Bargeldauszahlung GA 12345678",
        amount: amount.toFixed(2),
        flow: "expense",
        category: "Miscellaneous",
      })
      .returning({ id: budgetTransactions.id }),
  );
  return row?.id ?? "";
}

/** Giro + Portemonnaie + open 120 withdrawal (nothing split yet). */
async function setupOpenWithdrawal(userId: string) {
  const helpers = await import("@/test/db/integration-helpers");
  const { withUserDb } = await import("@/lib/db");
  const { createCashWalletLink } = await import(
    "@/lib/captain/budget/budget-cash-wallet"
  );
  const { postMatchedCashWithdrawalTransfers } = await import(
    "@/lib/captain/budget/budget-cash-withdrawal"
  );
  const giro = await helpers.createBankCashAccount(userId, `g-${Date.now()}`, {
    name: "Vitest Giro",
  });
  const slip = await seedSlip(userId, giro, 120);
  await createCashWalletLink(userId, { bankAccountId: giro }, { kind: "me" });
  await withUserDb(userId, (db) =>
    postMatchedCashWithdrawalTransfers(db, userId, [
      {
        budgetTransactionId: slip,
        accountId: giro,
        date: berlinToday(),
        amount: 120,
        payee: "Sparkasse",
        bankPayee: "Bargeldauszahlung GA 12345678",
        flow: "expense",
      },
    ]),
  );
  return { giro, slip };
}

async function seedCredit(
  userId: string,
  accountId: string,
  date: string,
  amount = 200,
) {
  const { withUserDb } = await import("@/lib/db");
  const { budgetTransactions } = await import("@/lib/db/domain-schema");
  const [row] = await withUserDb(userId, (db) =>
    db
      .insert(budgetTransactions)
      .values({
        userId,
        accountId,
        date,
        payee: "Bareinzahlung 200",
        bankPayee: "Bareinzahlung Filiale",
        amount: amount.toFixed(2),
        flow: "income",
        category: "Miscellaneous",
      })
      .returning({ id: budgetTransactions.id }),
  );
  return row?.id ?? "";
}

describe.skipIf(!hasDb)("Portemonnaie S4 deposits", () => {
  const prevFlag = process.env.PORTEMONNAIE_COMING_ENABLED;
  const prevSplit = process.env.ACTUALS_SPLIT_ENABLED;
  const users: string[] = [];
  beforeAll(() => {
    process.env.PORTEMONNAIE_COMING_ENABLED = "true";
    process.env.ACTUALS_SPLIT_ENABLED = "true";
  });
  afterAll(async () => {
    if (prevFlag === undefined) delete process.env.PORTEMONNAIE_COMING_ENABLED;
    else process.env.PORTEMONNAIE_COMING_ENABLED = prevFlag;
    if (prevSplit === undefined) delete process.env.ACTUALS_SPLIT_ENABLED;
    else process.env.ACTUALS_SPLIT_ENABLED = prevSplit;
    if (!hasDb) return;
    const { deleteTestUser } = await import("@/test/db/integration-helpers");
    for (const id of users) await deleteTestUser(id).catch(() => undefined);
  });

  it("S4-b: Bareinzahlung on my linked Giro → Offen deposit; before the cut-off ignored; never booked", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const user = await helpers.registerEphemeralCaptain("s4-deposit");
    users.push(user.id);
    const me = { kind: "me" } as const;
    const { giro } = await setupOpenWithdrawal(user.id);
    const before = await loadCashOverview(user.id, me);
    const credit = await seedCredit(user.id, giro, berlinToday());
    const old = await seedCredit(user.id, giro, "2020-01-02");
    const after = await loadCashOverview(user.id, me);
    expect(after.deposits?.open.map((d) => d.budgetTransactionId)).toEqual([
      credit,
    ]);
    expect(after.deposits?.open[0]?.amount).toBe(200);
    expect(
      after.deposits?.open.map((d) => d.budgetTransactionId),
    ).not.toContain(old);
    expect(after.deposits?.noWalletOffer).toEqual([]);
    // Detection only: the wallet balance is untouched (never auto-booked).
    expect(after.wallets[0]?.balance).toBe(before.wallets[0]?.balance);
  }, 60_000);

  it("S4 item 6 / done-when 9: picker books the deposit (wallet −200, Giro credit = Kontentransfer, no longer Offen); overspend only below 0", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { budgetTransactions } = await import("@/lib/db/domain-schema");
    const { eq } = await import("drizzle-orm");
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { bookCashDeposit } = await import(
      "@/lib/captain/budget/budget-cash-deposit"
    );
    const { cashDepositOverspend } = await import(
      "@/lib/captain/budget/budget-cash-deposit-shared"
    );
    const { BUDGET_ACCOUNT_TRANSFER_CATEGORY } = await import(
      "@/lib/captain/budget/budget-categories-shared"
    );
    const user = await helpers.registerEphemeralCaptain("s4-deposit-book");
    users.push(user.id);
    const me = { kind: "me" } as const;
    const { giro } = await setupOpenWithdrawal(user.id);
    const credit = await seedCredit(user.id, giro, berlinToday());
    const view = await loadCashOverview(user.id, me);
    const wallet = view.wallets[0];
    expect(wallet?.balance).toBe(120);
    // done-when 9 shape: 280 vs 240 → −40; 200 vs 240 → no warning.
    expect(cashDepositOverspend(240, 280)).toBe(-40);
    expect(cashDepositOverspend(240, 200)).toBeNull();
    expect(cashDepositOverspend(wallet?.balance ?? 0, 200)).toBe(-80);
    // S3-5: an overspend needs the explicit confirm flag.
    await expect(
      bookCashDeposit(user.id, {
        budgetTransactionId: credit,
        walletAccountId: wallet?.id ?? "",
      }),
    ).rejects.toMatchObject({ code: "CASH_DEPOSIT_OVERSPEND" });
    // A designated Portemonnaie cannot be booked below zero, even with the
    // old confirm flag. The credit stays Offen and the wallet stays 120.
    await expect(
      bookCashDeposit(user.id, {
        budgetTransactionId: credit,
        walletAccountId: wallet?.id ?? "",
        allowNegative: true,
      }),
    ).rejects.toMatchObject({ code: "CASH_DEPOSIT_OVERSPEND" });
    const after = await loadCashOverview(user.id, me);
    expect(after.wallets[0]?.balance).toBe(120);
    expect(after.deposits?.open.map((row) => row.budgetTransactionId)).toEqual([
      credit,
    ]);
    const [row] = await withUserDb(user.id, (db) =>
      db
        .select({ category: budgetTransactions.category })
        .from(budgetTransactions)
        .where(eq(budgetTransactions.id, credit)),
    );
    expect(row?.category).not.toBe(BUDGET_ACCOUNT_TRANSFER_CATEGORY);
    await expect(
      bookCashDeposit(user.id, {
        budgetTransactionId: credit,
        walletAccountId: wallet?.id ?? "",
        allowNegative: true,
      }),
    ).rejects.toMatchObject({ code: "CASH_DEPOSIT_OVERSPEND" });
    expect((await loadCashOverview(user.id, me)).wallets[0]?.balance).toBe(120);
  }, 60_000);

  it("two parallel bookings of one deposit into the one wallet → exactly one books", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { bookCashDeposit } = await import(
      "@/lib/captain/budget/budget-cash-deposit"
    );
    const user = await helpers.registerEphemeralCaptain("s4-deposit-race");
    users.push(user.id);
    const me = { kind: "me" } as const;
    const { giro } = await setupOpenWithdrawal(user.id);
    const credit = await seedCredit(user.id, giro, berlinToday(), 50);
    const before = await loadCashOverview(user.id, me);
    const own = before.wallets.filter((w) => w.userId === user.id);
    // One EUR Portemonnaie per member. Two calls still race on that wallet.
    expect(own).toHaveLength(1);
    const wallet = own[0];
    if (!wallet) throw new Error("missing wallet");
    const sum = (ws: typeof own) =>
      Math.round(ws.reduce((acc, w) => acc + w.balance, 0) * 100) / 100;
    const results = await Promise.allSettled(
      [wallet, wallet].map((w) =>
        bookCashDeposit(user.id, {
          budgetTransactionId: credit,
          walletAccountId: w.id,
          allowNegative: true,
        }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected");
    expect(
      (rejected as PromiseRejectedResult | undefined)?.reason,
    ).toMatchObject({
      code: expect.stringMatching(/^(CASH_DEPOSIT_ALREADY_BOOKED|NOT_FOUND)$/),
    });
    const after = await loadCashOverview(user.id, me);
    const ownAfter = after.wallets.filter((w) => w.userId === user.id);
    expect(sum(ownAfter)).toBe(Math.round((sum(own) - 50) * 100) / 100);
    expect(after.deposits?.open ?? []).toEqual([]);
  }, 60_000);

  it("S5 S3-9 (0175): a second logbook row with the same cash-deposit ref on another account is rejected by the DB", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { transactions } = await import("@/lib/db/domain-schema");
    const user = await helpers.registerEphemeralCaptain("s5-deposit-uidx");
    users.push(user.id);
    const a = await helpers.createBankCashAccount(user.id, `u1-${Date.now()}`, {
      name: "Portemonnaie A",
    });
    const b = await helpers.createBankCashAccount(user.id, `u2-${Date.now()}`, {
      name: "Portemonnaie B",
    });
    const row = (accountId: string, externalRef: string) => ({
      userId: user.id,
      accountId,
      symbol: "EUR",
      name: "Einzahlung",
      transactionType: "transfer_out" as const,
      transactionDate: berlinToday(),
      quantity: "10",
      amount: "10",
      amountEur: "10",
      currency: "EUR",
      externalRef,
    });
    const ref = "cash-deposit:00000000-0000-4000-8000-000000000175";
    await withUserDb(user.id, (db) =>
      db.insert(transactions).values(row(a, ref)),
    );
    await expect(
      withUserDb(user.id, (db) => db.insert(transactions).values(row(b, ref))),
    ).rejects.toThrow();
    // Other refs keep the old per-account rule (index is partial).
    await withUserDb(user.id, (db) =>
      db.insert(transactions).values([row(a, "other:1"), row(b, "other:1")]),
    );
  }, 60_000);
});
