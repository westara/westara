/**
 * Integration: linking reuses an eligible manual wallet.
 * Skips when DATABASE_URL is unset. Synthetic captains "Lena" and "Ben" only.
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

async function seedSlip(userId: string, accountId: string) {
  const { withUserDb } = await import("@/lib/db");
  const { budgetTransactions } = await import("@/lib/db/domain-schema");
  await withUserDb(userId, (db) =>
    db.insert(budgetTransactions).values({
      userId,
      accountId,
      date: new Date().toISOString().slice(0, 10),
      payee: "Sparkasse",
      bankPayee: "Bargeldauszahlung GA 12345678",
      amount: "100.00",
      flow: "expense",
      category: "Miscellaneous",
    }),
  );
}

async function cashAccountIds(userId: string): Promise<string[]> {
  const { withUserDb } = await import("@/lib/db");
  const { accounts } = await import("@/lib/db/domain-schema");
  const { and, eq } = await import("drizzle-orm");
  const rows = await withUserDb(userId, (db) =>
    db
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(eq(accounts.userId, userId), eq(accounts.accountType, "bank_cash")),
      ),
  );
  return rows.map((row) => row.id);
}

describe.skipIf(!hasDb)("Bargeld link reuses a manual wallet", () => {
  let lena: { id: string };
  let ben: { id: string };
  let giro = "";
  let manual = "";
  let benGiro = "";
  let benForeign = "";
  let foreignHousehold = "";

  beforeAll(async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withOwnerDb } = await import("@/lib/db");
    const { accounts, households } = await import("@/lib/db/domain-schema");
    const { eq } = await import("drizzle-orm");
    lena = await helpers.registerEphemeralCaptain("cash-lena");
    ben = await helpers.registerEphemeralCaptain("cash-ben");
    giro = await helpers.createBankCashAccount(lena.id, `giro-${Date.now()}`, {
      name: "Vitest Giro",
    });
    manual = await helpers.createBankCashAccount(
      lena.id,
      `manual-${Date.now()}`,
      { name: "Vitest Portemonnaie" },
    );
    await seedSlip(lena.id, giro);

    // Ben: a manual wallet tagged with a household that isn't his bank's.
    benGiro = await helpers.createBankCashAccount(
      ben.id,
      `bgiro-${Date.now()}`,
      { name: "Vitest Giro B" },
    );
    benForeign = await helpers.createBankCashAccount(
      ben.id,
      `bforeign-${Date.now()}`,
      { name: "Vitest Fremd" },
    );
    await seedSlip(ben.id, benGiro);
    await withOwnerDb(async (db) => {
      const [hh] = await db
        .insert(households)
        .values({ name: "Vitest Fremd-Haushalt", ownerId: lena.id })
        .returning({ id: households.id });
      foreignHousehold = hh?.id ?? "";
      await db
        .update(accounts)
        .set({ householdId: foreignHousehold })
        .where(eq(accounts.id, benForeign));
    });
  }, 60_000);

  afterAll(async () => {
    if (!hasDb) return;
    const { deleteTestUser } = await import("@/test/db/integration-helpers");
    for (const id of [ben?.id, lena?.id]) {
      if (id) await deleteTestUser(id).catch(() => undefined);
    }
  });

  it("does not adopt an ordinary cash account; it creates the Portemonnaie", async () => {
    const { createCashWalletLink } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { withUserDb } = await import("@/lib/db");
    const { cashWalletLinks } = await import("@/lib/db/cash-wallet-schema");
    const { eq } = await import("drizzle-orm");
    const undo = await createCashWalletLink(
      lena.id,
      { bankAccountId: giro },
      { kind: "me" },
    );
    const [link] = await withUserDb(lena.id, (db) =>
      db
        .select()
        .from(cashWalletLinks)
        .where(eq(cashWalletLinks.id, undo.linkId)),
    );
    expect(link?.walletAccountId).not.toBe(manual);
    expect(link?.walletCreated).toBe(true);
    expect(await cashAccountIds(lena.id)).toHaveLength(3);
  });

  it("never reuses a wallet from another household", async () => {
    const { createCashWalletLink } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { withUserDb } = await import("@/lib/db");
    const { cashWalletLinks } = await import("@/lib/db/cash-wallet-schema");
    const { eq } = await import("drizzle-orm");
    const undo = await createCashWalletLink(
      ben.id,
      { bankAccountId: benGiro },
      { kind: "me" },
    );
    const [link] = await withUserDb(ben.id, (db) =>
      db
        .select()
        .from(cashWalletLinks)
        .where(eq(cashWalletLinks.id, undo.linkId)),
    );
    expect(link?.walletAccountId).not.toBe(benForeign);
    expect(link?.walletCreated).toBe(true);
  });
});
