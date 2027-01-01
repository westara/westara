/**
 * Integration (Bargeld S1 15.10): one signed cash balance in all four places,
 * the empty-state CTA, and the ATM "Offen" state without a deposit.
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

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

async function logbook(
  userId: string,
  accountId: string,
  transactionType: "opening_balance" | "transfer_out",
  amountEur: number,
  transactionDate: string,
) {
  if (transactionType === "opening_balance") {
    const { addCashOpening } = await import(
      "@/lib/captain/budget/budget-cash-ledger"
    );
    await addCashOpening(userId, {
      walletAccountId: accountId,
      amount: amountEur,
      date: transactionDate,
    });
    return;
  }
  const { createLogbookTransaction } = await import(
    "@/lib/captain/reports/logbook-transactions-write"
  );
  await createLogbookTransaction(userId, {
    accountId,
    symbol: "EUR",
    transactionType,
    transactionDate,
    quantity: Math.abs(amountEur),
    price: 1,
    amountEur,
    currency: "EUR",
    confirmDuplicate: true,
  });
}

describe.skipIf(!hasDb)("Bargeld S1: one signed cash balance", () => {
  let solo: { id: string };
  let empty: { id: string };
  let atmUser: { id: string };
  let wallet = "";
  let mixed: { id: string };
  let mixedWallet = "";
  let atmWallet = "";
  let atmGiro = "";

  beforeAll(async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { budgetTransactions } = await import("@/lib/db/domain-schema");
    solo = await helpers.registerEphemeralCaptain("cash-s1-solo");
    empty = await helpers.registerEphemeralCaptain("cash-s1-empty");
    atmUser = await helpers.registerEphemeralCaptain("cash-s1-atm");

    wallet = await helpers.createBankCashAccount(
      solo.id,
      `s1-wallet-${Date.now()}`,
      { name: "Vitest Portemonnaie", isPortemonnaie: true },
    );
    await logbook(solo.id, wallet, "opening_balance", 50, isoDaysAgo(3));

    // Mixed wallet: logbook 50 + Haushaltsbuch cash expense 30 (S0-1).
    mixed = await helpers.registerEphemeralCaptain("cash-s1-mixed");
    mixedWallet = await helpers.createBankCashAccount(
      mixed.id,
      `s1-mixed-${Date.now()}`,
      { name: "Vitest Portemonnaie", isPortemonnaie: true },
    );
    await logbook(mixed.id, mixedWallet, "opening_balance", 50, isoDaysAgo(3));
    await withUserDb(mixed.id, (db) =>
      db.insert(budgetTransactions).values({
        userId: mixed.id,
        accountId: mixedWallet,
        date: isoDaysAgo(1),
        payee: "Bäckerei",
        amount: "30.00",
        flow: "expense",
        category: "Groceries",
      }),
    );

    atmGiro = await helpers.createBankCashAccount(
      atmUser.id,
      `s1-giro-${Date.now()}`,
      { name: "Vitest Giro" },
    );
    atmWallet = await helpers.createBankCashAccount(
      atmUser.id,
      `s1-atm-wallet-${Date.now()}`,
      { name: "Vitest Portemonnaie", isPortemonnaie: true },
    );
    await withUserDb(atmUser.id, (db) =>
      db.insert(budgetTransactions).values({
        userId: atmUser.id,
        accountId: atmGiro,
        // Today: unlinked Giro opens only on/after the wallet's creation.
        date: isoDaysAgo(0),
        payee: "Sparkasse",
        bankPayee: "Bargeldauszahlung GA 12345678",
        amount: "120.00",
        flow: "expense",
        category: "Miscellaneous",
      }),
    );
  }, 90_000);

  afterAll(async () => {
    if (!hasDb) return;
    const { deleteTestUser } = await import("@/test/db/integration-helpers");
    for (const id of [solo?.id, empty?.id, atmUser?.id, mixed?.id]) {
      if (id) await deleteTestUser(id).catch(() => undefined);
    }
  });

  it("50 then out 120: card, Konten row, fleet and net worth all show -70", async () => {
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { getAccountsSettings } = await import(
      "@/lib/captain/accounts/accounts-settings-query"
    );
    const { getFleetRows } = await import("@/lib/captain/fleet");
    const { allocateAssetClasses } = await import(
      "@/lib/captain/bridge/treasury-shared"
    );

    const overview = await loadCashOverview(solo.id);
    const card = overview.wallets.find((row) => row.id === wallet)?.balance;

    const settings = await getAccountsSettings(solo.id);
    const kontenRow = settings.find((row) => row.id === wallet)?.totalValue;

    const fleet = await getFleetRows(solo.id);
    const cashRows = fleet.filter((row) => row.accountId === wallet);
    const fleetCash = cashRows.reduce(
      (sum, row) => sum + (row.marketValue ?? 0),
      0,
    );

    const allocation = allocateAssetClasses(fleet);

    await expect(
      logbook(solo.id, wallet, "transfer_out", -120, isoDaysAgo(2)),
    ).rejects.toMatchObject({ code: "PORTEMONNAIE_USE_CASH_PAGE" });
    const expected = 50;
    expect({
      card,
      kontenRow,
      fleetCash,
      netWorth: allocation.total,
      allocationCash: allocation.cashValue,
    }).toEqual({
      card: expected,
      kontenRow: expected,
      fleetCash: expected,
      netWorth: expected,
      allocationCash: expected,
    });
    expect(cashRows).toHaveLength(1);
  });

  it("mixed wallet 50 logbook + 30 expense: 20 in all four places", async () => {
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { getAccountsSettings } = await import(
      "@/lib/captain/accounts/accounts-settings-query"
    );
    const { getFleetRows } = await import("@/lib/captain/fleet");
    const { allocateAssetClasses } = await import(
      "@/lib/captain/bridge/treasury-shared"
    );
    const overview = await loadCashOverview(mixed.id);
    const settings = await getAccountsSettings(mixed.id);
    const fleet = await getFleetRows(mixed.id);
    const allocation = allocateAssetClasses(fleet);
    const fleetCash = fleet
      .filter((row) => row.accountId === mixedWallet)
      .reduce((sum, row) => sum + (row.marketValue ?? 0), 0);
    const expected = 20;
    expect({
      card: overview.wallets.find((row) => row.id === mixedWallet)?.balance,
      kontenRow: settings.find((row) => row.id === mixedWallet)?.totalValue,
      fleetCash,
      netWorth: allocation.total,
      allocationCash: allocation.cashValue,
    }).toEqual({
      card: expected,
      kontenRow: expected,
      fleetCash: expected,
      netWorth: expected,
      allocationCash: expected,
    });
  });

  it("no cash account: card visible with the empty CTA, hidden in portfolio focus", async () => {
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { bridgeCashCardVariant, bridgeCashCardVisible } = await import(
      "@/components/captain/bridge/bridge-cash-card"
    );
    const overview = await loadCashOverview(empty.id);
    const client = { ...overview, suggestions: [] };
    expect(overview.wallets).toEqual([]);
    expect(bridgeCashCardVisible(client)).toBe(true);
    expect(bridgeCashCardVariant(client)).toBe("empty");
    expect(bridgeCashCardVisible(client, true)).toBe(false);
  });

  it("Giro ATM slip 120 with an eligible wallet: open 120, card variant open", async () => {
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { bridgeCashCardVariant } = await import(
      "@/components/captain/bridge/bridge-cash-card"
    );
    const overview = await loadCashOverview(atmUser.id);
    expect(overview.open).toHaveLength(1);
    expect(overview.open[0]?.amount).toBe(120);
    expect(overview.open[0]?.walletAccountId).toBe(atmWallet);
    expect(overview.open[0]?.bankAccountId).toBe(atmGiro);
    expect(bridgeCashCardVariant({ ...overview, suggestions: [] })).toBe(
      "open",
    );
  });
});
