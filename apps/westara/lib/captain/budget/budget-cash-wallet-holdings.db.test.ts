/**
 * Wallet holdings stay equal to the /cash stand after each ledger write.
 * Skips when DATABASE_URL is unset. Synthetic captains only.
 *
 * ATM post is money in. Bargeldeinzahlung is money out. CHF has no ATM path,
 * so those rows are logbook inserts plus the same helper the seed calls.
 */
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidateTag: () => undefined,
  revalidatePath: () => undefined,
  unstable_cache: (fn: unknown) => fn,
}));

vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
}));

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const TRANSFER = "Account transfer";

function berlinToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(
    new Date(),
  );
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

async function cashAndHolding(
  userId: string,
  accountId: string,
): Promise<{ cash: number; holding: number }> {
  const { withUserDb } = await import("@/lib/db");
  const { holdings } = await import("@/lib/db/domain-schema");
  const { and, eq } = await import("drizzle-orm");
  const { loadCashWalletBalances } = await import(
    "@/lib/captain/accounts/cash-wallet-balance"
  );
  const { isLogbookCashSymbol } = await import(
    "@/lib/captain/pricing/cash-symbol-shared"
  );
  return withUserDb(userId, async (db) => {
    const rows = await db
      .select({ symbol: holdings.symbol, quantity: holdings.quantity })
      .from(holdings)
      .where(
        and(eq(holdings.userId, userId), eq(holdings.accountId, accountId)),
      );
    const holding = rows
      .filter((row) => isLogbookCashSymbol(row.symbol))
      .reduce((sum, row) => sum + Number(row.quantity), 0);
    const cash =
      (await loadCashWalletBalances(db, [userId], [accountId])).get(
        accountId,
      ) ?? 0;
    return { cash: round2(cash), holding: round2(holding) };
  });
}

async function expectMatch(
  userId: string,
  accountId: string,
  stand: number,
): Promise<void> {
  const snap = await cashAndHolding(userId, accountId);
  expect(snap.cash).toBe(round2(stand));
  expect(snap.holding).toBe(snap.cash);
}

async function plantHolding(
  userId: string,
  accountId: string,
  symbol: string,
  quantity: string,
): Promise<void> {
  const { withUserDb } = await import("@/lib/db");
  const { holdings } = await import("@/lib/db/domain-schema");
  const currency = symbol === "CASH" ? "EUR" : symbol;
  await withUserDb(userId, (db) =>
    db.insert(holdings).values({
      userId,
      accountId,
      symbol,
      assetClass: "cash",
      currency,
      quantity,
      avgCost: "1",
      costBasis: Number(quantity).toFixed(2),
      lastPrice: "1",
      marketValue: Number(quantity).toFixed(2),
    }),
  );
}

async function plantTransfer(
  userId: string,
  accountId: string,
  symbol: string,
  transactionType: "transfer_in" | "transfer_out",
  amount: number,
): Promise<void> {
  const { withUserDb } = await import("@/lib/db");
  const { transactions } = await import("@/lib/db/domain-schema");
  const money = amount.toFixed(2);
  const currency = symbol === "CASH" ? "EUR" : symbol;
  await withUserDb(userId, (db) =>
    db.insert(transactions).values({
      userId,
      accountId,
      symbol,
      name: "Vitest",
      transactionType,
      quantity: money,
      amount: money,
      amountEur: money,
      currency,
      transactionDate: "2026-10-01",
    }),
  );
}

async function seedSlip(
  userId: string,
  accountId: string,
  amount: number,
): Promise<string> {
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

async function seedCredit(
  userId: string,
  accountId: string,
  amount: number,
): Promise<string> {
  const { withUserDb } = await import("@/lib/db");
  const { budgetTransactions } = await import("@/lib/db/domain-schema");
  const [row] = await withUserDb(userId, (db) =>
    db
      .insert(budgetTransactions)
      .values({
        userId,
        accountId,
        date: berlinToday(),
        payee: `Bareinzahlung ${amount}`,
        bankPayee: "Bareinzahlung Filiale",
        amount: amount.toFixed(2),
        flow: "income",
        category: "Miscellaneous",
      })
      .returning({ id: budgetTransactions.id }),
  );
  return row?.id ?? "";
}

describe.skipIf(!hasDb)("wallet holdings match the cash stand", () => {
  const users: string[] = [];

  afterAll(async () => {
    if (!hasDb) return;
    const { deleteTestUser } = await import("@/test/db/integration-helpers");
    for (const id of users) await deleteTestUser(id).catch(() => undefined);
  });

  it("EUR: deposit 500, withdrawals 120 and 50, split, undo, spend", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { createCashWalletLink, loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { postMatchedCashWithdrawalTransfers } = await import(
      "@/lib/captain/budget/budget-cash-withdrawal"
    );
    const { bookCashDeposit } = await import(
      "@/lib/captain/budget/budget-cash-deposit"
    );
    const { cashSplitAppend, undoLastCashSplit } = await import(
      "@/lib/captain/budget/budget-cash-split-stack"
    );
    const { spendCashFromWallet } = await import(
      "@/lib/captain/budget/budget-cash-spend"
    );
    const user = await helpers.registerEphemeralCaptain("wallet-holdings");
    users.push(user.id);
    const me = { kind: "me" } as const;
    const giro = await helpers.createBankCashAccount(
      user.id,
      `g-${Date.now()}`,
      {
        name: "Vitest Giro",
      },
    );
    const slip = await seedSlip(user.id, giro, 500);
    await createCashWalletLink(user.id, { bankAccountId: giro }, me);
    const linked = await loadCashOverview(user.id, me);
    const walletId = linked.wallets[0]?.id ?? "";
    expect(walletId).not.toBe("");
    await plantHolding(user.id, walletId, "EUR", "20");

    await withUserDb(user.id, (db) =>
      postMatchedCashWithdrawalTransfers(db, user.id, [
        {
          budgetTransactionId: slip,
          accountId: giro,
          date: berlinToday(),
          amount: 500,
          payee: "Sparkasse",
          bankPayee: "Bargeldauszahlung GA 12345678",
          flow: "expense",
        },
      ]),
    );
    await expectMatch(user.id, walletId, 500);

    const credit120 = await seedCredit(user.id, giro, 120);
    await bookCashDeposit(user.id, {
      budgetTransactionId: credit120,
      walletAccountId: walletId,
    });
    await expectMatch(user.id, walletId, 380);

    const credit50 = await seedCredit(user.id, giro, 50);
    await bookCashDeposit(user.id, {
      budgetTransactionId: credit50,
      walletAccountId: walletId,
    });
    await expectMatch(user.id, walletId, 330);

    await cashSplitAppend(
      user.id,
      slip,
      {
        mode: "append",
        parts: [{ amount: 80, category: "Groceries", notes: null }],
        remainderCategory: TRANSFER,
      },
      me,
    );
    await expectMatch(user.id, walletId, 250);

    await undoLastCashSplit(user.id, slip, me);
    await expectMatch(user.id, walletId, 330);

    await spendCashFromWallet(
      user.id,
      { amount: 30, category: "Groceries", date: berlinToday() },
      me,
    );
    await expectMatch(user.id, walletId, 300);
  }, 60_000);

  it("promote and switch rebuild a stale cash row", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { promoteCashAccountToPortemonnaie } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { switchCashPortemonnaie } = await import(
      "@/lib/captain/budget/budget-cash-portemonnaie-switch"
    );
    const me = { kind: "me" } as const;

    const promoter = await helpers.registerEphemeralCaptain("wallet-promote");
    users.push(promoter.id);
    const petty = await helpers.createBankCashAccount(
      promoter.id,
      `petty-${Date.now()}`,
      { name: "Petty Cash" },
    );
    await plantTransfer(promoter.id, petty, "EUR", "transfer_in", 80);
    await plantHolding(promoter.id, petty, "EUR", "20");
    await promoteCashAccountToPortemonnaie(promoter.id, petty, me);
    await expectMatch(promoter.id, petty, 80);

    const switcher = await helpers.registerEphemeralCaptain("wallet-switch");
    users.push(switcher.id);
    const current = await helpers.createBankCashAccount(
      switcher.id,
      `tin-${Date.now()}`,
      { name: "Portemonnaie", isPortemonnaie: true },
    );
    const next = await helpers.createBankCashAccount(
      switcher.id,
      `next-${Date.now()}`,
      { name: "Petty Cash" },
    );
    await plantTransfer(switcher.id, current, "EUR", "transfer_in", 100);
    await plantHolding(switcher.id, current, "EUR", "20");
    await plantTransfer(switcher.id, next, "EUR", "transfer_in", 40);
    await plantHolding(switcher.id, next, "EUR", "7");
    await switchCashPortemonnaie(switcher.id, next, me);
    await expectMatch(switcher.id, current, 100);
    await expectMatch(switcher.id, next, 40);
  }, 60_000);

  it("CHF: helper tracks +500, then −120 and −50", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { refreshWalletHoldingWithDb } = await import(
      "@/lib/captain/budget/budget-cash-wallet-holdings"
    );
    const user = await helpers.registerEphemeralCaptain("wallet-chf");
    users.push(user.id);
    const wallet = await helpers.createBankCashAccount(
      user.id,
      `chf-${Date.now()}`,
      {
        name: "Portemonnaie",
        nativeCurrency: "CHF",
        isPortemonnaie: true,
      },
    );
    await plantTransfer(user.id, wallet, "CHF", "transfer_in", 500);
    await plantHolding(user.id, wallet, "CHF", "20");
    await withUserDb(user.id, (db) =>
      refreshWalletHoldingWithDb(db, user.id, wallet),
    );
    await expectMatch(user.id, wallet, 500);

    await plantTransfer(user.id, wallet, "CHF", "transfer_out", 120);
    await withUserDb(user.id, (db) =>
      refreshWalletHoldingWithDb(db, user.id, wallet),
    );
    await expectMatch(user.id, wallet, 380);

    await plantTransfer(user.id, wallet, "CHF", "transfer_out", 50);
    await withUserDb(user.id, (db) =>
      refreshWalletHoldingWithDb(db, user.id, wallet),
    );
    await expectMatch(user.id, wallet, 330);
  }, 60_000);

  it("recompute reports 20.00→690.00 and writes only when apply is set", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { holdings } = await import("@/lib/db/domain-schema");
    const { and, eq } = await import("drizzle-orm");
    const { recomputeWalletHoldingsForUserWithDb, walletHoldingAccountHash } =
      await import("@/lib/captain/budget/budget-cash-wallet-holdings");
    const user = await helpers.registerEphemeralCaptain("wallet-drift");
    users.push(user.id);

    const eur = await helpers.createBankCashAccount(
      user.id,
      `eur-${Date.now()}`,
      {
        name: "Portemonnaie",
        isPortemonnaie: true,
      },
    );
    const chf = await helpers.createBankCashAccount(
      user.id,
      `chf-${Date.now()}`,
      {
        name: "Portemonnaie",
        nativeCurrency: "CHF",
        isPortemonnaie: true,
      },
    );
    await plantTransfer(user.id, eur, "EUR", "transfer_in", 690);
    await plantHolding(user.id, eur, "CASH", "20");
    await plantTransfer(user.id, chf, "CHF", "transfer_in", 690);
    await plantHolding(user.id, chf, "CHF", "20");

    const dry = await withUserDb(user.id, (db) =>
      recomputeWalletHoldingsForUserWithDb(db, user.id, { apply: false }),
    );
    expect(dry.drifted).toBe(2);
    expect(
      dry.drifts.map((row) => `${row.oldSum}→${row.newSum}`).sort(),
    ).toEqual(["20.00→690.00", "20.00→690.00"]);
    const hashes = new Set([
      walletHoldingAccountHash(eur),
      walletHoldingAccountHash(chf),
    ]);
    expect(dry.drifts.map((row) => row.accountHash).sort()).toEqual(
      [...hashes].sort(),
    );
    for (const row of dry.drifts) {
      expect(row.accountHash).toMatch(/^[0-9a-f]{12}$/);
      expect(row.accountHash).not.toBe(eur);
      expect(row.accountHash).not.toBe(chf);
    }
    const stillStale = await cashAndHolding(user.id, eur);
    expect(stillStale.holding).toBe(20);
    expect(stillStale.cash).toBe(690);

    await withUserDb(user.id, (db) =>
      recomputeWalletHoldingsForUserWithDb(db, user.id, { apply: true }),
    );
    await expectMatch(user.id, eur, 690);
    await expectMatch(user.id, chf, 690);
    const eurRows = await withUserDb(user.id, (db) =>
      db
        .select({ symbol: holdings.symbol, quantity: holdings.quantity })
        .from(holdings)
        .where(and(eq(holdings.userId, user.id), eq(holdings.accountId, eur))),
    );
    expect(eurRows.map((row) => row.symbol).sort()).toEqual(["EUR"]);
    expect(round2(Number(eurRows[0]?.quantity))).toBe(690);

    const again = await withUserDb(user.id, (db) =>
      recomputeWalletHoldingsForUserWithDb(db, user.id, { apply: false }),
    );
    expect(again.drifted).toBe(0);
    expect(again.drifts).toEqual([]);
  }, 60_000);
});
