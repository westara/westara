/**
 * Integration (Portemonnaie step 1): link race + wallet rule (REVIEW
 * Correction). Skips when DATABASE_URL is unset. Synthetic captains only.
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
const TRANSFER = "Account transfer";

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

/** Link the giro, post the 120 deposit, split 75 off. Returns the three numbers. */
async function withdraw120Split75(userId: string) {
  const helpers = await import("@/test/db/integration-helpers");
  const { withUserDb } = await import("@/lib/db");
  const { budgetTransactions } = await import("@/lib/db/domain-schema");
  const { eq } = await import("drizzle-orm");
  const { createCashWalletLink, loadCashOverview } = await import(
    "@/lib/captain/budget/budget-cash-wallet"
  );
  const { postMatchedCashWithdrawalTransfers } = await import(
    "@/lib/captain/budget/budget-cash-withdrawal"
  );
  const { splitBudgetTransaction } = await import(
    "@/lib/captain/budget/budget-split"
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
  await splitBudgetTransaction(userId, slip, {
    parts: [{ amount: 75, category: "Groceries" }],
    remainderCategory: TRANSFER,
  });
  const legs = await withUserDb(userId, (db) =>
    db
      .select({
        amount: budgetTransactions.amount,
        category: budgetTransactions.category,
      })
      .from(budgetTransactions)
      .where(eq(budgetTransactions.splitParentId, slip)),
  );
  const budget = legs
    .filter((leg) => leg.category !== TRANSFER)
    .reduce((sum, leg) => sum + Number(leg.amount), 0);
  const overview = await loadCashOverview(userId, { kind: "me" });
  const openRow = overview.open[0];
  return {
    budget,
    wallet: overview.total,
    open: overview.openTotal,
    autoRest: openRow?.autoRest === true,
    partlySplit: openRow?.partlySplit === true,
    categories: legs.map((leg) => leg.category).sort(),
  };
}

describe.skipIf(!hasDb)("Portemonnaie step 1", () => {
  const prevSplit = process.env.ACTUALS_SPLIT_ENABLED;
  const users: string[] = [];

  beforeAll(() => {
    process.env.ACTUALS_SPLIT_ENABLED = "true";
  });

  afterAll(async () => {
    if (prevSplit === undefined) delete process.env.ACTUALS_SPLIT_ENABLED;
    else process.env.ACTUALS_SPLIT_ENABLED = prevSplit;
    if (!hasDb) return;
    const { deleteTestUser } = await import("@/test/db/integration-helpers");
    for (const id of users) await deleteTestUser(id).catch(() => undefined);
  });

  it("5 parallel links: one link, one wallet, no orphan, same linkId", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { createCashWalletLink } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { withUserDb } = await import("@/lib/db");
    const { cashWalletLinks } = await import("@/lib/db/cash-wallet-schema");
    const { eq } = await import("drizzle-orm");
    const lena = await helpers.registerEphemeralCaptain("cash-race");
    users.push(lena.id);
    const giro = await helpers.createBankCashAccount(
      lena.id,
      `r-${Date.now()}`,
      {
        name: "Vitest Giro",
      },
    );
    await seedSlip(lena.id, giro, 100);
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        createCashWalletLink(lena.id, { bankAccountId: giro }, { kind: "me" }),
      ),
    );
    const links = await withUserDb(lena.id, (db) =>
      db
        .select()
        .from(cashWalletLinks)
        .where(eq(cashWalletLinks.userId, lena.id)),
    );
    expect(links).toHaveLength(1);
    expect(new Set(results.map((r) => r.linkId))).toEqual(
      new Set([links[0]?.id]),
    );
    const cash = await cashAccountIds(lena.id);
    expect(cash).toHaveLength(2); // giro + exactly one wallet
    expect(cash).toContain(links[0]?.walletAccountId);
  }, 60_000);

  it("auto-category ON (explicit opt-in): budget 120, wallet 0, 45 Offen as Bargeld ausgegeben", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withOwnerDb } = await import("@/lib/db");
    const { userSettings } = await import("@/lib/db/auth-schema");
    const ben = await helpers.registerEphemeralCaptain("cash-auto-on");
    users.push(ben.id);
    await withOwnerDb((db) =>
      db
        .insert(userSettings)
        .values({ userId: ben.id, cashAutoCategory: true })
        .onConflictDoUpdate({
          target: userSettings.userId,
          set: { cashAutoCategory: true },
        }),
    );
    const got = await withdraw120Split75(ben.id);
    expect({
      budget: got.budget,
      wallet: got.wallet,
      open: got.open,
      autoRest: got.autoRest,
      partlySplit: got.partlySplit,
    }).toEqual({
      budget: 120,
      wallet: 0,
      open: 45,
      autoRest: true,
      partlySplit: false,
    });
    expect(got.categories).toContain("cash_spent");
    expect(got.categories).not.toContain(TRANSFER);
  }, 60_000);

  it("auto-category OFF by default: budget 75, wallet 45, 45 open", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withOwnerDb } = await import("@/lib/db");
    const { userSettings } = await import("@/lib/db/auth-schema");
    const { eq } = await import("drizzle-orm");
    const mia = await helpers.registerEphemeralCaptain("cash-auto-off");
    users.push(mia.id);
    // No explicit setting: the column default (0171) and the code default apply.
    await withOwnerDb((db) =>
      db.insert(userSettings).values({ userId: mia.id }).onConflictDoNothing(),
    );
    const [row] = await withOwnerDb((db) =>
      db
        .select({ auto: userSettings.cashAutoCategory })
        .from(userSettings)
        .where(eq(userSettings.userId, mia.id)),
    );
    expect(row?.auto).toBe(false);
    const got = await withdraw120Split75(mia.id);
    expect({
      budget: got.budget,
      wallet: got.wallet,
      open: got.open,
      autoRest: got.autoRest,
      partlySplit: got.partlySplit,
    }).toEqual({
      budget: 75,
      wallet: 45,
      open: 45,
      autoRest: false,
      partlySplit: true,
    });
    expect(got.categories).not.toContain("cash_spent");
    expect(got.categories).toContain(TRANSFER);
  }, 60_000);
});
