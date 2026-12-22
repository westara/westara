/**
 * Portemonnaie v3 slice 1: the Übersicht card and the Konten "Portemonnaie"
 * row show the same number while a withdrawal is open (spec v3 §1: the open
 * withdrawal already counts as cash spent, the wallet stays at 240).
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
// getBridgePageData reads the request locale (headers) outside its cache.
vi.mock("@/lib/i18n/resolve-locale", () => ({
  resolveRequestLocale: async () => "de",
}));

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

function berlinToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(
    new Date(),
  );
}

describe.skipIf(!hasDb)("Portemonnaie card = Konten row", () => {
  let userId = "";

  beforeAll(async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { accounts, budgetTransactions } = await import(
      "@/lib/db/domain-schema"
    );
    const { eq } = await import("drizzle-orm");
    const { createLogbookTransaction } = await import(
      "@/lib/captain/reports/logbook-transactions-write"
    );
    userId = (await helpers.registerEphemeralCaptain("pm-v3-consistency")).id;
    const opening = async (accountId: string, amount: number) =>
      createLogbookTransaction(userId, {
        accountId,
        symbol: "EUR",
        transactionType: "opening_balance",
        transactionDate: "2026-10-01",
        quantity: amount,
        price: 1,
        amountEur: amount,
        currency: "EUR",
        confirmDuplicate: true,
      });
    const wallet = await helpers.createBankCashAccount(
      userId,
      `pm-w-${Date.now()}`,
      { name: "Portemonnaie", isPortemonnaie: true },
    );
    await opening(wallet, 240);
    // A real Giro carries its bank (institution / IBAN): never cash on hand.
    const giro = await helpers.createBankCashAccount(
      userId,
      `pm-g-${Date.now()}`,
      { name: "Giro" },
    );
    await withUserDb(userId, (db) =>
      db
        .update(accounts)
        .set({ institutionName: "Testbank", ibanLast4: "4242" })
        .where(eq(accounts.id, giro)),
    );
    await opening(giro, 2000);
    await withUserDb(userId, (db) =>
      db.insert(budgetTransactions).values({
        userId,
        accountId: giro,
        date: berlinToday(),
        payee: "Sparkasse",
        bankPayee: "Bargeldauszahlung GA 12345678",
        amount: "100.00",
        flow: "expense",
        category: "Miscellaneous",
      }),
    );
  }, 90_000);

  afterAll(async () => {
    const helpers = await import("@/test/db/integration-helpers");
    if (userId) await helpers.deleteTestUser(userId);
  });

  it("open withdrawal: card 240 = Konten Portemonnaie row 240 (Bridge page path)", {
    timeout: 60_000,
  }, async () => {
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { getAccountsSettings } = await import(
      "@/lib/captain/accounts/accounts-settings-query"
    );
    const { getBridgePageData } = await import("@/lib/captain/bridge");
    const { projectBridgeAccountCard } = await import(
      "@/lib/captain/bridge/bridge-account-card-shared"
    );
    const overview = await loadCashOverview(userId);
    expect(overview.open).toHaveLength(1);
    expect(overview.total).toBe(240);

    // Same inputs as app/(captain)/bridge/page.tsx: settings rows, live
    // marks from getBridgePageData, and the wealth target (Vermögen).
    const [rows, data] = await Promise.all([
      getAccountsSettings(userId),
      getBridgePageData(userId),
    ]);
    for (const scope of ["unified", "household"] as const) {
      const card = projectBridgeAccountCard(
        rows,
        (row) => row.id,
        scope,
        data.accountLiveMarks,
        { total: data.totalWealth },
      );
      const byId = new Map(
        (card?.groups ?? []).flatMap((group) =>
          group.rows.map((row) => [row.id, row.value] as const),
        ),
      );
      expect(byId.get("cashOnHand")).toBe(overview.total);
      // Giro: 2.000 opening − 100 ATM slip; never in the Portemonnaie row.
      expect(byId.get("giro")).toBe(1900);
      expect(card?.net).toBe(2140);
    }
    expect(data.totalWealth).toBe(2140);
  });
});

describe.skipIf(!hasDb)("Portemonnaie card = Konten row (negative)", () => {
  let userId = "";

  beforeAll(async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { createLogbookTransaction } = await import(
      "@/lib/captain/reports/logbook-transactions-write"
    );
    userId = (await helpers.registerEphemeralCaptain("pm-v3-negative")).id;
    const wallet = await helpers.createBankCashAccount(
      userId,
      `pm-neg-${Date.now()}`,
      { name: "Portemonnaie", isPortemonnaie: true },
    );
    const entry = async (
      transactionType: "opening_balance" | "transfer_out",
      amountEur: number,
      transactionDate: string,
    ) =>
      createLogbookTransaction(userId, {
        accountId: wallet,
        symbol: "EUR",
        transactionType,
        transactionDate,
        quantity: Math.abs(amountEur),
        price: 1,
        amountEur,
        currency: "EUR",
        confirmDuplicate: true,
      });
    await entry("opening_balance", 50, "2026-10-01");
  }, 90_000);

  afterAll(async () => {
    const helpers = await import("@/test/db/integration-helpers");
    if (userId) await helpers.deleteTestUser(userId);
  });

  it("−35: card, Konten Portemonnaie row and Netto all −35 (Bridge page path)", {
    timeout: 60_000,
  }, async () => {
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { getAccountsSettings } = await import(
      "@/lib/captain/accounts/accounts-settings-query"
    );
    const { getBridgePageData } = await import("@/lib/captain/bridge");
    const { projectBridgeAccountCard } = await import(
      "@/lib/captain/bridge/bridge-account-card-shared"
    );
    const { createLogbookTransaction } = await import(
      "@/lib/captain/reports/logbook-transactions-write"
    );
    const opened = await loadCashOverview(userId);
    const walletId = opened.wallets[0]?.id ?? "";
    await expect(
      createLogbookTransaction(userId, {
        accountId: walletId,
        symbol: "EUR",
        transactionType: "transfer_out",
        transactionDate: "2026-10-02",
        quantity: 85,
        price: 1,
        amountEur: -85,
        currency: "EUR",
        confirmDuplicate: true,
      }),
    ).rejects.toMatchObject({ code: "PORTEMONNAIE_NON_NEGATIVE" });
    const overview = await loadCashOverview(userId);
    expect(overview.total).toBe(50);
    const [rows, data] = await Promise.all([
      getAccountsSettings(userId),
      getBridgePageData(userId),
    ]);
    for (const scope of ["unified", "household"] as const) {
      const card = projectBridgeAccountCard(
        rows,
        (row) => row.id,
        scope,
        data.accountLiveMarks,
        { total: data.totalWealth },
      );
      const byId = new Map(
        (card?.groups ?? []).flatMap((group) =>
          group.rows.map((row) => [row.id, row.value] as const),
        ),
      );
      expect(byId.get("cashOnHand")).toBe(50);
      expect(card?.net).toBe(50);
    }
    expect(data.totalWealth).toBe(50);
  });
});
