/**
 * Integration: cash_auto_category write path.
 * Skips when DATABASE_URL is unset (local box). CI quality sets
 * DATABASE_URL (ci.yml) and `pnpm test` includes this file — not skipped there.
 * Synthetic captains only.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { isDomainErrorCode } from "@/lib/api/domain-error-shared";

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

describe.skipIf(!hasDb)("cash_auto_category write path", () => {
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

  it("OFF does nothing", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { autoBookOpenCashWithdrawals, setCashAutoCategory } = await import(
      "@/lib/captain/budget/budget-cash-auto-book"
    );
    const user = await helpers.registerEphemeralCaptain("auto-off");
    users.push(user.id);
    await setCashAutoCategory(user.id, false);
    await setupOpenWithdrawal(user.id);
    const before = await loadCashOverview(user.id, { kind: "me" });
    expect(before.openTotal).toBe(120);
    const { booked } = await autoBookOpenCashWithdrawals(user.id);
    expect(booked).toBe(0);
    const after = await loadCashOverview(user.id, { kind: "me" });
    expect(after.openTotal).toBe(120);
  }, 60_000);

  it("ON books own open withdrawal; re-run is safe", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { budgetTransactions } = await import("@/lib/db/domain-schema");
    const { eq } = await import("drizzle-orm");
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { autoBookOpenCashWithdrawals, setCashAutoCategory } = await import(
      "@/lib/captain/budget/budget-cash-auto-book"
    );
    const user = await helpers.registerEphemeralCaptain("auto-on");
    users.push(user.id);
    await setCashAutoCategory(user.id, true);
    const { slip } = await setupOpenWithdrawal(user.id);
    const first = await autoBookOpenCashWithdrawals(user.id);
    expect(first.booked).toBe(1);
    const after = await loadCashOverview(user.id, { kind: "me" });
    // Wallet deposit is gone. The whole amount stays Offen as autoRest
    // (Bargeld ausgegeben, split optional) and is not a second deposit.
    expect(after.wallets[0]?.balance).toBe(0);
    expect(after.openTotal).toBe(120);
    expect(after.open).toEqual([
      expect.objectContaining({
        budgetTransactionId: slip,
        amount: 120,
        autoRest: true,
        existingParts: [],
      }),
    ]);
    expect(after.open[0]?.partlySplit).toBeUndefined();
    const legs = await withUserDb(user.id, (db) =>
      db
        .select({
          category: budgetTransactions.category,
          amount: budgetTransactions.amount,
        })
        .from(budgetTransactions)
        .where(eq(budgetTransactions.splitParentId, slip)),
    );
    expect(
      legs.map((leg) => [leg.category, Math.abs(Number(leg.amount))]),
    ).toEqual([["cash_spent", 120]]);
    const second = await autoBookOpenCashWithdrawals(user.id);
    expect(second.booked).toBe(0);
    const again = await loadCashOverview(user.id, { kind: "me" });
    expect(again.wallets[0]?.balance).toBe(0);
    expect(again.openTotal).toBe(120);
    expect(again.open).toHaveLength(1);
  }, 60_000);

  it("OFF leaves existing bookings alone", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { budgetTransactions } = await import("@/lib/db/domain-schema");
    const { eq } = await import("drizzle-orm");
    const { autoBookOpenCashWithdrawals, setCashAutoCategory } = await import(
      "@/lib/captain/budget/budget-cash-auto-book"
    );
    const user = await helpers.registerEphemeralCaptain("auto-leave");
    users.push(user.id);
    await setCashAutoCategory(user.id, true);
    const { slip } = await setupOpenWithdrawal(user.id);
    await autoBookOpenCashWithdrawals(user.id);
    const before = await withUserDb(user.id, (db) =>
      db
        .select({
          id: budgetTransactions.id,
          category: budgetTransactions.category,
        })
        .from(budgetTransactions)
        .where(eq(budgetTransactions.splitParentId, slip)),
    );
    await setCashAutoCategory(user.id, false);
    await autoBookOpenCashWithdrawals(user.id);
    const after = await withUserDb(user.id, (db) =>
      db
        .select({
          id: budgetTransactions.id,
          category: budgetTransactions.category,
        })
        .from(budgetTransactions)
        .where(eq(budgetTransactions.splitParentId, slip)),
    );
    expect(after).toEqual(before);
  }, 60_000);

  it("leaves a partner's open withdrawal untouched (own member only)", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withOwnerDb } = await import("@/lib/db");
    const { householdMembers } = await import("@/lib/db/schema");
    const { ensurePersonalHousehold } = await import(
      "@/lib/entitlements/household"
    );
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { autoBookOpenCashWithdrawals, setCashAutoCategory } = await import(
      "@/lib/captain/budget/budget-cash-auto-book"
    );

    const owner = await helpers.registerEphemeralCaptain("auto-owner");
    const partner = await helpers.registerEphemeralCaptain("auto-partner");
    users.push(owner.id, partner.id);

    const household = await ensurePersonalHousehold(
      owner.id,
      "Vitest AutoBook HH",
    );
    await withOwnerDb(async (db) => {
      await db.insert(householdMembers).values({
        householdId: household.id,
        userId: partner.id,
        role: "member",
      });
    });

    await setupOpenWithdrawal(partner.id);
    await setCashAutoCategory(owner.id, true);
    await setCashAutoCategory(partner.id, false);

    const before = await loadCashOverview(partner.id, { kind: "me" });
    expect(before.openTotal).toBe(120);

    const { booked } = await autoBookOpenCashWithdrawals(owner.id);
    expect(booked).toBe(0);

    const after = await loadCashOverview(partner.id, { kind: "me" });
    expect(after.openTotal).toBe(120);
  }, 60_000);

  it("enabling while split is off throws SPLIT_DISABLED (no saved toast)", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { setCashAutoCategory } = await import(
      "@/lib/captain/budget/budget-cash-auto-book"
    );
    const user = await helpers.registerEphemeralCaptain("auto-split-off");
    users.push(user.id);
    const prev = process.env.ACTUALS_SPLIT_ENABLED;
    process.env.ACTUALS_SPLIT_ENABLED = "false";
    try {
      await expect(setCashAutoCategory(user.id, true)).rejects.toSatisfy(
        (err: unknown) => isDomainErrorCode(err, "SPLIT_DISABLED"),
      );
    } finally {
      if (prev === undefined) delete process.env.ACTUALS_SPLIT_ENABLED;
      else process.env.ACTUALS_SPLIT_ENABLED = prev;
    }
  }, 60_000);
  it("each household member sees their own Portemonnaie, never the other's", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withOwnerDb } = await import("@/lib/db");
    const { householdMembers } = await import("@/lib/db/schema");
    const { ensurePersonalHousehold } = await import(
      "@/lib/entitlements/household"
    );
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const owner = await helpers.registerEphemeralCaptain("wallet-owner");
    const partner = await helpers.registerEphemeralCaptain("wallet-partner");
    users.push(owner.id, partner.id);
    const household = await ensurePersonalHousehold(
      owner.id,
      "Vitest Wallet HH",
    );
    await withOwnerDb(async (db) => {
      await db.insert(householdMembers).values({
        householdId: household.id,
        userId: partner.id,
        role: "member",
      });
    });
    await setupOpenWithdrawal(owner.id);
    await setupOpenWithdrawal(partner.id);

    const mine = await loadCashOverview(owner.id, { kind: "me" });
    const theirs = await loadCashOverview(partner.id, { kind: "me" });
    expect(mine.wallets).toHaveLength(1);
    expect(theirs.wallets).toHaveLength(1);
    expect(mine.wallets.every((w) => w.userId === owner.id)).toBe(true);
    expect(theirs.wallets.every((w) => w.userId === partner.id)).toBe(true);
    expect(mine.wallets[0]?.id).not.toBe(theirs.wallets[0]?.id);
    expect(mine.openTotal).toBe(120);
    expect(theirs.openTotal).toBe(120);
  }, 60_000);
});
