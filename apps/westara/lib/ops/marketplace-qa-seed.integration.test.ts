/**
 * Marketplace QA seed on a real database. Synthetic captains only.
 * Allowlist refusal, a non-member, seed, repeat, and undo.
 */
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: () => undefined,
  revalidatePath: () => undefined,
  unstable_cache: (fn: unknown) => fn,
}));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
}));

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("marketplace QA seed", () => {
  const users: string[] = [];
  const prevQa = process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS;

  afterAll(async () => {
    if (prevQa === undefined) delete process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS;
    else process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS = prevQa;
    if (!hasDb) return;
    const { deleteTestUser } = await import("@/test/db/integration-helpers");
    for (const id of users) await deleteTestUser(id).catch(() => undefined);
  });

  it("with PORTEMONNAIE_QA_HOUSEHOLD_IDS unset, a code-listed household passes the allowlist and a non-listed household is forbidden", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { ensurePersonalHousehold, getHouseholdForDataScope } = await import(
      "@/lib/entitlements/household"
    );
    const { seedMarketplaceQa } = await import("@/lib/ops/marketplace-qa-seed");
    const { OPS_QA_SEED_HOUSEHOLD_IDS } = await import(
      "@/lib/captain/budget/portemonnaie-enabled-shared"
    );
    const member = await helpers.registerEphemeralCaptain("mqa-member");
    const outsider = await helpers.registerEphemeralCaptain("mqa-outsider");
    users.push(member.id, outsider.id);
    await ensurePersonalHousehold(member.id);
    const householdId = String((await getHouseholdForDataScope(member.id))?.id);
    expect(householdId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );

    delete process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS;
    expect(
      (OPS_QA_SEED_HOUSEHOLD_IDS as readonly string[]).includes(
        householdId.toLowerCase(),
      ),
    ).toBe(false);
    // Allowlist runs before the member check, so NOT_FOUND means the code id passed.
    for (const listedId of OPS_QA_SEED_HOUSEHOLD_IDS) {
      await expect(
        seedMarketplaceQa({ householdId: listedId, userId: member.id }),
      ).rejects.toMatchObject({ code: "NOT_FOUND", httpStatus: 404 });
    }
    await expect(
      seedMarketplaceQa({ householdId, userId: member.id }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", httpStatus: 403 });

    process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS = householdId;
    await expect(
      seedMarketplaceQa({ householdId, userId: outsider.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", httpStatus: 404 });
  }, 60_000);

  it("seeds MCP rows, leaves a Portemonnaie-style payee, and undo clears only its own rows", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { and, eq, like } = await import("drizzle-orm");
    const { withUserDb } = await import("@/lib/db");
    const { accounts, budgetEntries, budgetTransactions, transactions } =
      await import("@/lib/db/domain-schema");
    const { ensurePersonalHousehold, getHouseholdForDataScope } = await import(
      "@/lib/entitlements/household"
    );
    const { setIlliquidEnabled, getIlliquidEnabled } = await import(
      "@/lib/captain/profile/user-settings"
    );
    const {
      mcpGetBudgetSummary,
      mcpListTransactions,
      mcpListBudgetRules,
      mcpListContracts,
    } = await import("@/lib/captain/mcp/mcp-read-tools");
    const { mcpListHoldings } = await import("@/lib/captain/mcp/mcp-holdings");
    const { mcpListIlliquidAssets } = await import(
      "@/lib/captain/mcp/mcp-illiquid"
    );
    const { mcpGetCashWallets } = await import(
      "@/lib/captain/mcp/mcp-cash-wallets"
    );
    const seedMod = await import("@/lib/ops/marketplace-qa-seed");
    const { QA_MARKETPLACE_SLUG_PREFIX, QA_MARKETPLACE_NOTE } = await import(
      "@/lib/ops/marketplace-qa-seed-shared"
    );

    const user = await helpers.registerEphemeralCaptain("mqa-seed");
    users.push(user.id);
    await ensurePersonalHousehold(user.id);
    const householdId = String((await getHouseholdForDataScope(user.id))?.id);
    await setIlliquidEnabled(user.id, false);
    const keeperId = await helpers.createBankCashAccount(
      user.id,
      `keep-mqa-${Date.now()}`,
      { name: "Keep me" },
    );
    await withUserDb(user.id, (db) =>
      db.insert(budgetTransactions).values({
        userId: user.id,
        accountId: keeperId,
        date: "2026-10-02",
        payee: "QA SYNTHETIC",
        amount: "1.00",
        flow: "expense",
        category: "Miscellaneous",
      }),
    );
    await withUserDb(user.id, (db) =>
      db.insert(transactions).values({
        userId: user.id,
        accountId: keeperId,
        symbol: "KEEPME",
        name: "Keep me",
        transactionType: "buy",
        quantity: "1",
        price: "10",
        amount: "10.00",
        amountEur: "-10.00",
        currency: "EUR",
        fxRate: "1",
        transactionDate: "2026-10-02",
        notes: "not-seed",
      }),
    );

    process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS = householdId;
    const seeded = await seedMod.seedMarketplaceQa({
      householdId,
      userId: user.id,
    });
    expect(seeded.created).toBe(true);
    expect(seeded.illiquidEnabledPrior).toBe(false);
    expect(seeded.illiquidEnabled).toBe(true);
    expect(seeded.transactions).toBeGreaterThanOrEqual(5);
    expect(seeded.rules).toBeGreaterThanOrEqual(2);
    expect(seeded.contracts).toBeGreaterThanOrEqual(2);
    expect(seeded.holdings).toBeGreaterThanOrEqual(2);
    expect(seeded.logbookBuys).toBeGreaterThanOrEqual(2);
    expect(seeded.illiquidAssets).toBeGreaterThanOrEqual(2);
    expect(seeded.budgetEntries).toBeGreaterThan(20);
    expect(await getIlliquidEnabled(user.id)).toBe(true);

    const again = await seedMod.seedMarketplaceQa({
      householdId,
      userId: user.id,
    });
    expect(again.created).toBe(false);
    expect(again.transactions).toBe(seeded.transactions);
    expect(again.logbookBuys).toBe(seeded.logbookBuys);

    const depotBuys = await withUserDb(user.id, (db) =>
      db
        .select({
          symbol: transactions.symbol,
          transactionType: transactions.transactionType,
          quantity: transactions.quantity,
          price: transactions.price,
          amount: transactions.amount,
          amountEur: transactions.amountEur,
          importHash: transactions.importHash,
          accountId: transactions.accountId,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, user.id),
            like(transactions.importHash, "qa-synthetic-marketplace:%"),
          ),
        ),
    );
    expect(depotBuys.map((row) => row.symbol).sort()).toEqual([
      "QASYNTH1",
      "QASYNTH2",
    ]);
    expect(new Set(depotBuys.map((row) => row.accountId)).size).toBe(1);
    for (const row of depotBuys) {
      expect(row.transactionType).toBe("buy");
      expect(row.importHash?.startsWith("qa-synthetic-marketplace:")).toBe(
        true,
      );
      expect(Number(row.quantity) * Number(row.price)).toBe(Number(row.amount));
      expect(Number(row.amountEur)).toBe(-Number(row.amount));
    }

    const ctx = {
      userId: user.id,
      personFilter: { kind: "me" as const },
      includeArt9: false,
      locale: "de",
    };
    const summary = await mcpGetBudgetSummary(ctx, { year: 2026, month: 10 });
    expect(summary.byCategory.length).toBeGreaterThan(0);
    const txs = await mcpListTransactions(ctx, {
      from: "2026-08-01",
      to: "2026-10-31",
      limit: 50,
    });
    expect(txs.rows.length).toBeGreaterThanOrEqual(5);
    expect(txs.rows.some((row) => row.payee.startsWith("QA SYNTHETIC "))).toBe(
      true,
    );
    const rules = await mcpListBudgetRules(ctx);
    expect(rules.rules.length).toBeGreaterThanOrEqual(2);
    const contracts = await mcpListContracts(ctx);
    expect(contracts.contracts.length).toBeGreaterThanOrEqual(2);
    const holdings = await mcpListHoldings({
      userId: user.id,
      includeArt9: false,
    });
    expect(holdings.holdings.length).toBeGreaterThanOrEqual(2);
    const illiquid = await mcpListIlliquidAssets({
      userId: user.id,
      includeArt9: false,
      locale: "de",
    });
    expect(illiquid.assets.length).toBeGreaterThanOrEqual(2);
    expect(illiquid.preferenceNote).toBeNull();
    const cash = await mcpGetCashWallets({
      userId: user.id,
      includeArt9: false,
    });
    expect(
      cash.wallets.some((row) => row.name.startsWith("QA SYNTHETIC")),
    ).toBe(false);

    const undone = await seedMod.undoMarketplaceQaSeed({
      householdId,
      userId: user.id,
    });
    expect(undone.removedAccounts).toBeGreaterThanOrEqual(4);
    expect(undone.removedRows).toBeGreaterThan(0);
    expect(undone.illiquidEnabledRestored).toBe(true);
    expect(await getIlliquidEnabled(user.id)).toBe(false);

    const left = await withUserDb(user.id, async (db) => {
      const slugs = await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(
          and(
            eq(accounts.userId, user.id),
            like(accounts.slug, `${QA_MARKETPLACE_SLUG_PREFIX}%`),
          ),
        );
      const notes = await db
        .select({ id: budgetEntries.id })
        .from(budgetEntries)
        .where(
          and(
            eq(budgetEntries.userId, user.id),
            eq(budgetEntries.notes, QA_MARKETPLACE_NOTE),
          ),
        );
      const keeper = await db
        .select({ payee: budgetTransactions.payee })
        .from(budgetTransactions)
        .where(eq(budgetTransactions.userId, user.id));
      const logbook = await db
        .select({
          symbol: transactions.symbol,
          importHash: transactions.importHash,
        })
        .from(transactions)
        .where(eq(transactions.userId, user.id));
      return { slugs: slugs.length, notes: notes.length, keeper, logbook };
    });
    expect(left.slugs).toBe(0);
    expect(left.notes).toBe(0);
    expect(left.keeper.map((row) => row.payee)).toEqual(["QA SYNTHETIC"]);
    expect(left.logbook.map((row) => row.symbol)).toEqual(["KEEPME"]);
    expect(
      left.logbook.some((row) =>
        row.importHash?.startsWith("qa-synthetic-marketplace:"),
      ),
    ).toBe(false);

    const second = await seedMod.undoMarketplaceQaSeed({
      householdId,
      userId: user.id,
    });
    expect(second).toMatchObject({
      removedAccounts: 0,
      removedRows: 0,
      illiquidEnabledRestored: false,
    });
    expect(await getIlliquidEnabled(user.id)).toBe(false);
  }, 90_000);

  it("fills logbook buys on an existing depot without wiping other seed rows", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { and, eq, like } = await import("drizzle-orm");
    const { withUserDb } = await import("@/lib/db");
    const { budgetTransactions, holdings, transactions } = await import(
      "@/lib/db/domain-schema"
    );
    const { ensurePersonalHousehold, getHouseholdForDataScope } = await import(
      "@/lib/entitlements/household"
    );
    const { seedMarketplaceQa } = await import("@/lib/ops/marketplace-qa-seed");

    const user = await helpers.registerEphemeralCaptain("mqa-logbook");
    users.push(user.id);
    await ensurePersonalHousehold(user.id);
    const householdId = String((await getHouseholdForDataScope(user.id))?.id);
    process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS = householdId;

    const seeded = await seedMarketplaceQa({ householdId, userId: user.id });
    expect(seeded.created).toBe(true);
    expect(seeded.logbookBuys).toBeGreaterThanOrEqual(2);

    await withUserDb(user.id, (db) =>
      db
        .delete(transactions)
        .where(
          and(
            eq(transactions.userId, user.id),
            like(transactions.importHash, "qa-synthetic-marketplace:%"),
          ),
        ),
    );

    const filled = await seedMarketplaceQa({ householdId, userId: user.id });
    expect(filled.created).toBe(false);
    expect(filled.logbookBuys).toBe(2);
    expect(filled.transactions).toBe(seeded.transactions);
    expect(filled.holdings).toBe(seeded.holdings);
    expect(filled.budgetEntries).toBe(seeded.budgetEntries);
    expect(filled.contracts).toBe(seeded.contracts);
    expect(filled.rules).toBe(seeded.rules);
    expect(filled.illiquidAssets).toBe(seeded.illiquidAssets);

    const rows = await withUserDb(user.id, async (db) => {
      const buys = await db
        .select({
          symbol: transactions.symbol,
          transactionType: transactions.transactionType,
          importHash: transactions.importHash,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, user.id),
            like(transactions.importHash, "qa-synthetic-marketplace:%"),
          ),
        );
      const holdingRows = await db
        .select({ symbol: holdings.symbol })
        .from(holdings)
        .where(eq(holdings.userId, user.id));
      const budget = await db
        .select({ id: budgetTransactions.id })
        .from(budgetTransactions)
        .where(
          and(
            eq(budgetTransactions.userId, user.id),
            like(budgetTransactions.importHash, "qa-synthetic-marketplace:%"),
          ),
        );
      return { buys, holdingRows, budget: budget.length };
    });
    expect(rows.buys.map((row) => row.symbol).sort()).toEqual([
      "QASYNTH1",
      "QASYNTH2",
    ]);
    expect(rows.buys.every((row) => row.transactionType === "buy")).toBe(true);
    expect(rows.holdingRows.map((row) => row.symbol).sort()).toEqual([
      "QASYNTH1",
      "QASYNTH2",
    ]);
    expect(rows.budget).toBe(seeded.transactions);

    const third = await seedMarketplaceQa({ householdId, userId: user.id });
    expect(third.created).toBe(false);
    expect(third.logbookBuys).toBe(2);
    expect(third.transactions).toBe(seeded.transactions);
    expect(third.holdings).toBe(seeded.holdings);
  }, 90_000);

  it("does not turn Sachwerte off when they were already on", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { ensurePersonalHousehold, getHouseholdForDataScope } = await import(
      "@/lib/entitlements/household"
    );
    const { setIlliquidEnabled, getIlliquidEnabled } = await import(
      "@/lib/captain/profile/user-settings"
    );
    const { seedMarketplaceQa, undoMarketplaceQaSeed } = await import(
      "@/lib/ops/marketplace-qa-seed"
    );
    const user = await helpers.registerEphemeralCaptain("mqa-flag");
    users.push(user.id);
    await ensurePersonalHousehold(user.id);
    const householdId = String((await getHouseholdForDataScope(user.id))?.id);
    await setIlliquidEnabled(user.id, true);
    process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS = householdId;
    const seeded = await seedMarketplaceQa({ householdId, userId: user.id });
    expect(seeded.illiquidEnabledPrior).toBe(true);
    expect(seeded.illiquidEnabled).toBe(true);
    const undone = await undoMarketplaceQaSeed({
      householdId,
      userId: user.id,
    });
    expect(undone.illiquidEnabledRestored).toBe(false);
    expect(await getIlliquidEnabled(user.id)).toBe(true);
  }, 90_000);
});
