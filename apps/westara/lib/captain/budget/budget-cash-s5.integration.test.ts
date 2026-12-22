/**
 * Integration: Portemonnaie S5 on a real DB. Synthetic captains only.
 * - D4 AUM snapshot writer: a CHF Portemonnaie is out of the stored totals;
 *   a CHF Sparkonto stays in. The product flag does not change that.
 * - Every household is on. The Ops seed allowlist is a separate gate.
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

function berlinToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(
    new Date(),
  );
}

describe.skipIf(!hasDb)("Portemonnaie S5", () => {
  const users: string[] = [];
  const prevFlag = process.env.PORTEMONNAIE_COMING_ENABLED;
  const prevQa = process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS;

  afterAll(async () => {
    if (prevFlag === undefined) delete process.env.PORTEMONNAIE_COMING_ENABLED;
    else process.env.PORTEMONNAIE_COMING_ENABLED = prevFlag;
    if (prevQa === undefined) delete process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS;
    else process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS = prevQa;
    if (!hasDb) return;
    const { deleteTestUser } = await import("@/test/db/integration-helpers");
    for (const id of users) await deleteTestUser(id).catch(() => undefined);
  });

  it("AUM writer (D4): FX Portemonnaie out of the stored totals; FX Sparkonto in", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { accounts } = await import("@/lib/db/domain-schema");
    const { eq } = await import("drizzle-orm");
    const { insertLogbookTransactionInDb, finalizeLogbookAccountSymbols } =
      await import("@/lib/captain/reports/logbook-transactions-write");
    const { fxCashWalletAccountIdsForUser } = await import(
      "@/lib/captain/budget/budget-cash-fx-snapshot"
    );
    const user = await helpers.registerEphemeralCaptain("s5-aum");
    users.push(user.id);
    const add = async (currency: string, wallet = false) => {
      const id = await helpers.createBankCashAccount(
        user.id,
        `${currency}-${wallet}-${Date.now()}`,
        { nativeCurrency: currency },
      );
      if (wallet) {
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
    await add("EUR");
    const sparkonto = await add("CHF");
    const chf = await add("CHF", true);

    delete process.env.PORTEMONNAIE_COMING_ENABLED;
    delete process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS;
    const ids = await withUserDb(user.id, (db) =>
      fxCashWalletAccountIdsForUser(db, user.id),
    );
    expect([...ids]).toEqual([chf]);
    expect(ids.has(sparkonto)).toBe(false);
  }, 60_000);

  it("every household is on, with the old env unset", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { getHouseholdForDataScope, ensurePersonalHousehold } = await import(
      "@/lib/entitlements/household"
    );
    const { isPortemonnaieEnabledForUser } = await import(
      "@/lib/captain/budget/portemonnaie-enabled"
    );
    const listed = await helpers.registerEphemeralCaptain("s5-qa-in");
    const other = await helpers.registerEphemeralCaptain("s5-qa-out");
    users.push(listed.id, other.id);
    await ensurePersonalHousehold(listed.id).catch(() => undefined);
    await ensurePersonalHousehold(other.id).catch(() => undefined);
    const household = await getHouseholdForDataScope(listed.id);
    expect(household?.id).toBeTruthy();
    delete process.env.PORTEMONNAIE_COMING_ENABLED;
    delete process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS;
    expect(await isPortemonnaieEnabledForUser(listed.id)).toBe(true);
    expect(await isPortemonnaieEnabledForUser(other.id)).toBe(true);
    process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS = String(household?.id);
    expect(await isPortemonnaieEnabledForUser(other.id)).toBe(true);
  }, 60_000);

  it("Ops QA seed: with PORTEMONNAIE_QA_HOUSEHOLD_IDS unset a code-listed household passes and a non-listed household is forbidden; seed is synthetic and idempotent; undo removes it fully", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { accounts, budgetTransactions, transactions } = await import(
      "@/lib/db/domain-schema"
    );
    const { cashWalletLinks } = await import("@/lib/db/cash-wallet-schema");
    const { eq } = await import("drizzle-orm");
    const { ensurePersonalHousehold, getHouseholdForDataScope } = await import(
      "@/lib/entitlements/household"
    );
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const seedMod = await import("@/lib/ops/portemonnaie-qa-seed");
    const { OPS_QA_SEED_HOUSEHOLD_IDS } = await import(
      "@/lib/captain/budget/portemonnaie-enabled-shared"
    );
    const user = await helpers.registerEphemeralCaptain("s5-qa-seed");
    users.push(user.id);
    await ensurePersonalHousehold(user.id).catch(() => undefined);
    const householdId = String((await getHouseholdForDataScope(user.id))?.id);
    const count = async () =>
      withUserDb(user.id, async (db) => ({
        accounts: (
          await db.select().from(accounts).where(eq(accounts.userId, user.id))
        ).length,
        slips: (
          await db
            .select()
            .from(budgetTransactions)
            .where(eq(budgetTransactions.userId, user.id))
        ).length,
        tx: (
          await db
            .select()
            .from(transactions)
            .where(eq(transactions.userId, user.id))
        ).length,
        links: (
          await db
            .select()
            .from(cashWalletLinks)
            .where(eq(cashWalletLinks.userId, user.id))
        ).length,
      }));
    const before = await count();

    process.env.PORTEMONNAIE_COMING_ENABLED = "true";
    delete process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS;
    expect(
      (OPS_QA_SEED_HOUSEHOLD_IDS as readonly string[]).includes(
        householdId.toLowerCase(),
      ),
    ).toBe(false);
    // Allowlist runs before the member check, so NOT_FOUND means the code id passed.
    for (const listedId of OPS_QA_SEED_HOUSEHOLD_IDS) {
      await expect(
        seedMod.seedPortemonnaieQa({ householdId: listedId, userId: user.id }),
      ).rejects.toMatchObject({ code: "NOT_FOUND", httpStatus: 404 });
    }
    await expect(
      seedMod.seedPortemonnaieQa({ householdId, userId: user.id }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", httpStatus: 403 });

    process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS = householdId;
    // S3-b: two parallel seeds → exactly one seed (one Giro).
    const pair = await Promise.allSettled([
      seedMod.seedPortemonnaieQa({ householdId, userId: user.id }),
      seedMod.seedPortemonnaieQa({ householdId, userId: user.id }),
    ]);
    const done = pair
      .filter((r) => r.status === "fulfilled")
      .map((r) => (r as PromiseFulfilledResult<{ created: boolean }>).value);
    expect(done.filter((r) => r.created)).toHaveLength(1);
    const first = done.find((r) => r.created);
    expect(first).toMatchObject({ created: true, withdrawals: 2, deposits: 1 });
    const giros = await withUserDb(user.id, (db) =>
      db
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.slug, seedMod.QA_SEED_GIRO_SLUG)),
    );
    expect(giros).toHaveLength(1);
    // D2 / smoke §3 (D4): CHF Sparkonto in net worth, CHF Portemonnaie out.
    const chf = await withUserDb(user.id, (db) =>
      db
        .select({ id: accounts.id, slug: accounts.slug })
        .from(accounts)
        .where(eq(accounts.userId, user.id)),
    );
    const idOf = (slug: string) => chf.find((a) => a.slug === slug)?.id;
    const sparkonto = idOf("qa-synthetic-sparkonto-chf");
    const chfWallet = idOf("qa-synthetic-wallet-chf");
    expect(sparkonto && chfWallet).toBeTruthy();
    const { getNetWorthFleetRows } = await import(
      "@/lib/captain/budget/budget-cash-fx-networth"
    );
    const nw = new Set(
      (await getNetWorthFleetRows(user.id, { kind: "me" })).map(
        (r) => r.accountId,
      ),
    );
    expect(nw.has(String(sparkonto))).toBe(true);
    expect(nw.has(String(chfWallet))).toBe(false);
    const again = await seedMod.seedPortemonnaieQa({
      householdId,
      userId: user.id,
    });
    expect(again.created).toBe(false);
    const view = await loadCashOverview(user.id, { kind: "me" });
    expect(view.wallets.length).toBe(1);
    expect(view.total).toBe(170);
    expect(view.open.length).toBe(2);
    expect(view.deposits?.open.length).toBe(1);

    const undone = await seedMod.undoPortemonnaieQaSeed({
      householdId,
      userId: user.id,
    });
    // Link undo already drops the wallet it created; the seed drops the Giro.
    expect(undone.removedAccounts).toBeGreaterThanOrEqual(1);
    expect(await count()).toEqual(before);
  }, 60_000);
});
