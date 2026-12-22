/**
 * Integration (S0 hotfix): re-splitting a partly split ATM withdrawal must
 * keep the earlier lines. The cash sheet sends only the new lines.
 * 120 → 45 Groceries → +30 Restaurants leaves 45 in the wallet.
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
const TRANSFER = "Account transfer";

function berlinToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" }).format(
    new Date(),
  );
}

async function setupWithdrawal120(userId: string): Promise<string> {
  const helpers = await import("@/test/db/integration-helpers");
  const { withUserDb } = await import("@/lib/db");
  const { budgetTransactions } = await import("@/lib/db/domain-schema");
  const { createCashWalletLink } = await import(
    "@/lib/captain/budget/budget-cash-wallet"
  );
  const { postMatchedCashWithdrawalTransfers } = await import(
    "@/lib/captain/budget/budget-cash-withdrawal"
  );
  const giro = await helpers.createBankCashAccount(userId, `g-${Date.now()}`, {
    name: "Vitest Giro",
  });
  const [row] = await withUserDb(userId, (db) =>
    db
      .insert(budgetTransactions)
      .values({
        userId,
        accountId: giro,
        date: berlinToday(),
        payee: "Sparkasse",
        bankPayee: "Bargeldauszahlung GA 12345678",
        amount: "120.00",
        flow: "expense",
        category: "Miscellaneous",
      })
      .returning({ id: budgetTransactions.id }),
  );
  const slip = row?.id ?? "";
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
  return slip;
}

async function legsOf(userId: string, slip: string) {
  const { withUserDb } = await import("@/lib/db");
  const { budgetTransactions } = await import("@/lib/db/domain-schema");
  const { eq } = await import("drizzle-orm");
  const rows = await withUserDb(userId, (db) =>
    db
      .select({
        amount: budgetTransactions.amount,
        category: budgetTransactions.category,
      })
      .from(budgetTransactions)
      .where(eq(budgetTransactions.splitParentId, slip)),
  );
  return rows.map((leg) => `${leg.category}:${Number(leg.amount)}`).sort();
}

describe.skipIf(!hasDb)("cash re-split keeps earlier lines (S0)", () => {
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

  it("120 → 45 → 30 (sheet sends only new lines): wallet 45, both lines kept", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { splitBudgetTransaction } = await import(
      "@/lib/captain/budget/budget-split"
    );
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const captain = await helpers.registerEphemeralCaptain("cash-resplit");
    users.push(captain.id);
    const slip = await setupWithdrawal120(captain.id);

    await splitBudgetTransaction(captain.id, slip, {
      parts: [{ amount: 45, category: "Groceries" }],
      remainderCategory: TRANSFER,
    });
    expect((await loadCashOverview(captain.id, { kind: "me" })).total).toBe(75);

    await splitBudgetTransaction(captain.id, slip, {
      parts: [{ amount: 30, category: "Restaurants" }],
      remainderCategory: TRANSFER,
    });
    expect(await legsOf(captain.id, slip)).toEqual(
      [`${TRANSFER}:45`, "Groceries:45", "Restaurants:30"].sort(),
    );
    const overview = await loadCashOverview(captain.id, { kind: "me" });
    expect({ wallet: overview.total, open: overview.openTotal }).toEqual({
      wallet: 45,
      open: 45,
    });
  }, 60_000);

  it("explicit replace (editor/undo) still replaces the whole split", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { splitBudgetTransaction } = await import(
      "@/lib/captain/budget/budget-split"
    );
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const captain = await helpers.registerEphemeralCaptain("cash-replace");
    users.push(captain.id);
    const slip = await setupWithdrawal120(captain.id);
    await splitBudgetTransaction(captain.id, slip, {
      parts: [{ amount: 45, category: "Groceries" }],
      remainderCategory: TRANSFER,
      mode: "append",
    });
    await splitBudgetTransaction(captain.id, slip, {
      parts: [{ amount: 30, category: "Restaurants" }],
      remainderCategory: TRANSFER,
      mode: "replace",
    });
    expect(await legsOf(captain.id, slip)).toEqual(
      [`${TRANSFER}:90`, "Restaurants:30"].sort(),
    );
    expect((await loadCashOverview(captain.id, { kind: "me" })).total).toBe(90);
  }, 60_000);

  it("append over the open amount is rejected and keeps the earlier split", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { splitBudgetTransaction } = await import(
      "@/lib/captain/budget/budget-split"
    );
    const captain = await helpers.registerEphemeralCaptain("cash-over");
    users.push(captain.id);
    const slip = await setupWithdrawal120(captain.id);
    await splitBudgetTransaction(captain.id, slip, {
      parts: [{ amount: 45, category: "Groceries" }],
      remainderCategory: TRANSFER,
    });
    await expect(
      splitBudgetTransaction(captain.id, slip, {
        parts: [{ amount: 80, category: "Restaurants" }],
        remainderCategory: TRANSFER,
        mode: "append",
      }),
    ).rejects.toThrow();
    expect(await legsOf(captain.id, slip)).toEqual(
      [`${TRANSFER}:75`, "Groceries:45"].sort(),
    );
  }, 60_000);
});
