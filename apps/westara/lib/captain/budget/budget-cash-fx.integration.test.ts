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

function berlinToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(
    new Date(),
  );
}

describe.skipIf(!hasDb)("Portemonnaie S4-c (D4 EUR-only)", () => {
  const users: string[] = [];
  const prevFlag = process.env.PORTEMONNAIE_COMING_ENABLED;

  afterAll(async () => {
    if (prevFlag === undefined) delete process.env.PORTEMONNAIE_COMING_ENABLED;
    else process.env.PORTEMONNAIE_COMING_ENABLED = prevFlag;
    if (!hasDb) return;
    const { deleteTestUser } = await import("@/test/db/integration-helpers");
    for (const id of users) await deleteTestUser(id).catch(() => undefined);
  });

  it("abroad 52,30 € on a EUR Giro books +52,30 € to the EUR wallet; a manual CHF wallet is dimmed and outside the card total", async () => {
    process.env.PORTEMONNAIE_COMING_ENABLED = "true";
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { budgetTransactions } = await import("@/lib/db/domain-schema");
    const { createCashWalletLink, loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { postMatchedCashWithdrawalTransfers } = await import(
      "@/lib/captain/budget/budget-cash-withdrawal"
    );
    const user = await helpers.registerEphemeralCaptain("s4c");
    users.push(user.id);
    const giro = await helpers.createBankCashAccount(
      user.id,
      `g-${Date.now()}`,
      {
        name: "Vitest Giro",
      },
    );
    const bankPayee = "Bargeldauszahlung GA 12345678 Zuerich CHF 50,00";
    const [slip] = await withUserDb(user.id, (db) =>
      db
        .insert(budgetTransactions)
        .values({
          userId: user.id,
          accountId: giro,
          date: berlinToday(),
          payee: "Sparkasse",
          bankPayee,
          amount: "52.30",
          flow: "expense",
          category: "Miscellaneous",
        })
        .returning({ id: budgetTransactions.id }),
    );
    await createCashWalletLink(
      user.id,
      { bankAccountId: giro },
      { kind: "me" },
    );
    await withUserDb(user.id, (db) =>
      postMatchedCashWithdrawalTransfers(db, user.id, [
        {
          budgetTransactionId: slip?.id ?? "",
          accountId: giro,
          date: berlinToday(),
          amount: 52.3,
          payee: "Sparkasse",
          bankPayee,
          flow: "expense",
        },
      ]),
    );
    // S0-1: a hand-kept CHF Sparkonto is not a wallet: no fx row, counted.
    const sparkonto = await helpers.createBankCashAccount(
      user.id,
      `chf-${Date.now()}`,
      { nativeCurrency: "CHF", name: "Sparkonto CHF" },
    );
    const view = await loadCashOverview(user.id, { kind: "me" });
    expect(view.wallets).toHaveLength(1);
    expect(view.wallets[0]?.balance).toBe(52.3);
    expect(view.total).toBe(52.3);
    expect(view.wallets.some((w) => w.id === sparkonto)).toBe(false);
    expect(view.fxWallets).toBeUndefined();
    // A CHF Portemonnaie (another member's only wallet) is dimmed.
    const other = await helpers.registerEphemeralCaptain("s4c-chfwallet");
    users.push(other.id);
    const chf = await helpers.createBankCashAccount(
      other.id,
      `chfw-${Date.now()}`,
      { nativeCurrency: "CHF", name: "Franken" },
    );
    const { accounts } = await import("@/lib/db/domain-schema");
    const { eq } = await import("drizzle-orm");
    await withUserDb(other.id, (db) =>
      db
        .update(accounts)
        .set({ isPortemonnaie: true })
        .where(eq(accounts.id, chf)),
    );
    const otherView = await loadCashOverview(other.id, { kind: "me" });
    expect(otherView.fxWallets?.map((w) => [w.id, w.currency])).toEqual([
      [chf, "CHF"],
    ]);
  }, 60_000);

  it("S4-c net worth: a CHF Portemonnaie is out; a CHF Sparkonto stays in", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { insertLogbookTransactionInDb, finalizeLogbookAccountSymbols } =
      await import("@/lib/captain/reports/logbook-transactions-write");
    const { getNetWorthFleetRows } = await import(
      "@/lib/captain/budget/budget-cash-fx-networth"
    );
    const user = await helpers.registerEphemeralCaptain("s4c-nw");
    users.push(user.id);
    const add = async (currency: string, wallet = false) => {
      const id = await helpers.createBankCashAccount(
        user.id,
        `${currency}-${wallet}-${Date.now()}`,
        { nativeCurrency: currency },
      );
      if (wallet) {
        const { accounts } = await import("@/lib/db/domain-schema");
        const { eq } = await import("drizzle-orm");
        await withUserDb(user.id, (db) =>
          db
            .update(accounts)
            .set({ isPortemonnaie: true })
            .where(eq(accounts.id, id)),
        );
      }
      await withUserDb(user.id, async (db) => {
        await insertLogbookTransactionInDb(db, user.id, {
          accountId: id,
          symbol: currency,
          name: "Start",
          transactionType: "transfer_in",
          transactionDate: berlinToday(),
          quantity: 100,
          amountEur: 100,
          currency,
          deferSideEffects: true,
        });
        await finalizeLogbookAccountSymbols(db, user.id, [
          { accountId: id, symbol: currency },
        ]);
      });
      return id;
    };
    const eur = await add("EUR");
    const sparkonto = await add("CHF");
    const chf = await add("CHF", true);
    const on = new Set(
      (await getNetWorthFleetRows(user.id, { kind: "me" })).map(
        (r) => r.accountId,
      ),
    );
    expect(on.has(eur)).toBe(true);
    expect(on.has(sparkonto)).toBe(true);
    expect(on.has(chf)).toBe(false);
    const { getLivePortfolioSnapshot } = await import(
      "@/lib/captain/reports/aum-report"
    );
    const { hasFleetData } = await import("@/lib/captain/fleet/fleet-state");
    const live = await getLivePortfolioSnapshot(user.id, { kind: "me" });
    expect(live.hasData).toBe(true);
    expect(await hasFleetData(user.id, { kind: "me" })).toBe(true);
    const onlyWallet = await helpers.registerEphemeralCaptain("s4c-nw-only");
    users.push(onlyWallet.id);
    const lone = await helpers.createBankCashAccount(
      onlyWallet.id,
      `lone-${Date.now()}`,
      { nativeCurrency: "CHF" },
    );
    const { accounts } = await import("@/lib/db/domain-schema");
    const { eq } = await import("drizzle-orm");
    await withUserDb(onlyWallet.id, async (db) => {
      await db
        .update(accounts)
        .set({ isPortemonnaie: true })
        .where(eq(accounts.id, lone));
      await insertLogbookTransactionInDb(db, onlyWallet.id, {
        accountId: lone,
        symbol: "CHF",
        name: "Start",
        transactionType: "transfer_in",
        transactionDate: berlinToday(),
        quantity: 50,
        amountEur: 50,
        currency: "CHF",
        deferSideEffects: true,
      });
      await finalizeLogbookAccountSymbols(db, onlyWallet.id, [
        { accountId: lone, symbol: "CHF" },
      ]);
    });
    expect(await hasFleetData(onlyWallet.id, { kind: "me" })).toBe(false);
  }, 60_000);
});
