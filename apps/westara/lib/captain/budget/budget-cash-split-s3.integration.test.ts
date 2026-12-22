/**
 * Integration: Portemonnaie S3 split + undo (S3-a) and S2-d on a real DB.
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

describe.skipIf(!hasDb)("Portemonnaie S3 split + undo", () => {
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

  it("S3-a: undo restores the wallet deposit and the open withdrawal", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { budgetTransactions } = await import("@/lib/db/domain-schema");
    const { eq } = await import("drizzle-orm");
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { splitBudgetTransaction, unsplitBudgetTransaction } = await import(
      "@/lib/captain/budget/budget-split"
    );
    const { BUDGET_ACCOUNT_TRANSFER_CATEGORY } = await import(
      "@/lib/captain/budget/budget-categories-shared"
    );
    const user = await helpers.registerEphemeralCaptain("s3-undo");
    users.push(user.id);
    const { slip } = await setupOpenWithdrawal(user.id);
    const me = { kind: "me" } as const;
    const before = await loadCashOverview(user.id, me);
    expect(before.openTotal).toBe(120);
    const balanceBefore = before.wallets[0]?.balance;
    expect(balanceBefore).toBe(120);

    await splitBudgetTransaction(
      user.id,
      slip,
      {
        parts: [{ amount: 45, category: "Groceries", notes: null }],
        remainderCategory: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      },
      me,
    );
    const split = await loadCashOverview(user.id, me);
    expect(split.wallets[0]?.balance).toBe(75);

    await unsplitBudgetTransaction(user.id, slip, me);
    const after = await loadCashOverview(user.id, me);
    expect(after.wallets[0]?.balance).toBe(balanceBefore);
    expect(after.openTotal).toBe(120);
    expect(after.open[0]?.partlySplit).toBeUndefined();
    const legs = await withUserDb(user.id, (db) =>
      db
        .select({ category: budgetTransactions.category })
        .from(budgetTransactions)
        .where(eq(budgetTransactions.splitParentId, slip)),
    );
    expect(legs.map((leg) => leg.category)).not.toContain("Groceries");
  }, 60_000);

  it("S2-d: auto-category ON never books a partly split withdrawal", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { splitBudgetTransaction } = await import(
      "@/lib/captain/budget/budget-split"
    );
    const { autoBookOpenCashWithdrawals, setCashAutoCategory } = await import(
      "@/lib/captain/budget/budget-cash-auto-book"
    );
    const { BUDGET_ACCOUNT_TRANSFER_CATEGORY } = await import(
      "@/lib/captain/budget/budget-categories-shared"
    );
    const user = await helpers.registerEphemeralCaptain("s2d-partly");
    users.push(user.id);
    const me = { kind: "me" } as const;
    const { slip } = await setupOpenWithdrawal(user.id);
    await splitBudgetTransaction(
      user.id,
      slip,
      {
        parts: [{ amount: 45, category: "Groceries", notes: null }],
        remainderCategory: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      },
      me,
    );
    const partly = await loadCashOverview(user.id, me);
    await setCashAutoCategory(user.id, true);
    const { booked } = await autoBookOpenCashWithdrawals(user.id);
    expect(booked).toBe(0);
    const after = await loadCashOverview(user.id, me);
    expect(after.openTotal).toBe(partly.openTotal);
  }, 60_000);

  it("auto-category ON at the flip + sheet append: earlier part kept, rest moves to Bargeld ausgegeben once", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { budgetTransactions } = await import("@/lib/db/domain-schema");
    const { and, eq } = await import("drizzle-orm");
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { splitBudgetTransaction } = await import(
      "@/lib/captain/budget/budget-split"
    );
    const { autoBookOpenCashWithdrawals, setCashAutoCategory } = await import(
      "@/lib/captain/budget/budget-cash-auto-book"
    );
    const { BUDGET_ACCOUNT_TRANSFER_CATEGORY } = await import(
      "@/lib/captain/budget/budget-categories-shared"
    );
    const user = await helpers.registerEphemeralCaptain("flip-append");
    users.push(user.id);
    const me = { kind: "me" } as const;
    const { slip } = await setupOpenWithdrawal(user.id);
    await splitBudgetTransaction(
      user.id,
      slip,
      {
        mode: "append",
        parts: [{ amount: 45, category: "Groceries", notes: null }],
        remainderCategory: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      },
      me,
    );
    // The flip: the user turns auto-category ON with a partly split row open.
    await setCashAutoCategory(user.id, true);
    expect((await autoBookOpenCashWithdrawals(user.id)).booked).toBe(0);
    await splitBudgetTransaction(
      user.id,
      slip,
      {
        mode: "append",
        parts: [{ amount: 30, category: "Transport", notes: null }],
        remainderCategory: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      },
      me,
    );
    expect((await autoBookOpenCashWithdrawals(user.id)).booked).toBe(0);
    const legs = await withUserDb(user.id, (db) =>
      db
        .select({
          category: budgetTransactions.category,
          amount: budgetTransactions.amount,
        })
        .from(budgetTransactions)
        .where(
          and(
            eq(budgetTransactions.splitParentId, slip),
            eq(budgetTransactions.splitRole, "leg"),
          ),
        ),
    );
    const spent = legs
      .filter((leg) => leg.category !== BUDGET_ACCOUNT_TRANSFER_CATEGORY)
      .map((leg) => [leg.category, Math.abs(Number(leg.amount))])
      .sort();
    // Append with auto-category ON books the rest as cash_spent once
    // (45 + 30 + 45 = 120). The wallet deposit is gone. The 45 rest stays
    // Offen as autoRest so Aufteilen stays optional, and it is not booked
    // again. The flip itself books nothing (S2-d).
    expect(spent).toEqual([
      ["Groceries", 45],
      ["Transport", 30],
      ["cash_spent", 45],
    ]);
    const total = legs.reduce(
      (sum, leg) => sum + Math.abs(Number(leg.amount)),
      0,
    );
    expect(total).toBeCloseTo(120);
    const after = await loadCashOverview(user.id, me);
    expect(after.wallets[0]?.balance).toBe(0);
    expect(after.openTotal).toBe(45);
    expect(after.open).toEqual([
      expect.objectContaining({
        budgetTransactionId: slip,
        amount: 45,
        autoRest: true,
      }),
    ]);
    expect(after.open[0]?.partlySplit).toBeUndefined();
    expect(
      [...(after.open[0]?.existingParts ?? [])].sort((a, b) =>
        a.category.localeCompare(b.category),
      ),
    ).toEqual([
      { amount: 45, category: "Groceries", notes: null },
      { amount: 30, category: "Transport", notes: null },
    ]);
  }, 60_000);

  it("second undo is idempotent: no double effect, wallet stays 120", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { splitBudgetTransaction, unsplitBudgetTransaction } = await import(
      "@/lib/captain/budget/budget-split"
    );
    const { BUDGET_ACCOUNT_TRANSFER_CATEGORY } = await import(
      "@/lib/captain/budget/budget-categories-shared"
    );
    const user = await helpers.registerEphemeralCaptain("undo-twice");
    users.push(user.id);
    const me = { kind: "me" } as const;
    const { slip } = await setupOpenWithdrawal(user.id);
    await splitBudgetTransaction(
      user.id,
      slip,
      {
        mode: "append",
        parts: [{ amount: 45, category: "Groceries", notes: null }],
        remainderCategory: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      },
      me,
    );
    await unsplitBudgetTransaction(user.id, slip, me);
    const once = await loadCashOverview(user.id, me);
    await unsplitBudgetTransaction(user.id, slip, me).catch(() => undefined);
    const twice = await loadCashOverview(user.id, me);
    expect(once.wallets[0]?.balance).toBe(120);
    expect(twice.wallets[0]?.balance).toBe(120);
    expect(twice.openTotal).toBe(once.openTotal);
    expect(twice.open).toEqual(once.open);
  }, 60_000);

  it("foreign household: B never sees A's withdrawal and cannot split or undo it", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { budgetTransactions } = await import("@/lib/db/domain-schema");
    const { and, eq } = await import("drizzle-orm");
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { splitBudgetTransaction, unsplitBudgetTransaction } = await import(
      "@/lib/captain/budget/budget-split"
    );
    const { BUDGET_ACCOUNT_TRANSFER_CATEGORY } = await import(
      "@/lib/captain/budget/budget-categories-shared"
    );
    const a = await helpers.registerEphemeralCaptain("authz-a");
    const b = await helpers.registerEphemeralCaptain("authz-b");
    users.push(a.id, b.id);
    const { slip } = await setupOpenWithdrawal(a.id);
    const viewB = await loadCashOverview(b.id, { kind: "me" });
    expect(viewB.open.map((row) => row.budgetTransactionId)).not.toContain(
      slip,
    );
    expect(JSON.stringify(viewB)).not.toContain(slip);
    await expect(
      splitBudgetTransaction(
        b.id,
        slip,
        {
          mode: "append",
          parts: [{ amount: 45, category: "Groceries", notes: null }],
          remainderCategory: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
        },
        { kind: "me" },
      ),
    ).rejects.toThrow();
    await expect(
      unsplitBudgetTransaction(b.id, slip, { kind: "me" }),
    ).rejects.toThrow();
    const legs = await withUserDb(a.id, (db) =>
      db
        .select({ id: budgetTransactions.id })
        .from(budgetTransactions)
        .where(
          and(
            eq(budgetTransactions.splitParentId, slip),
            eq(budgetTransactions.splitRole, "leg"),
          ),
        ),
    );
    expect(legs).toHaveLength(0);
    const viewA = await loadCashOverview(a.id, { kind: "me" });
    expect(viewA.openTotal).toBe(120);
  }, 60_000);

  it("S4 done-when 2 (flag on): auto-booked 120 → Offen 120; split 75 → 75 + 45 Bargeld ausgegeben, wallet unchanged, Offen 45", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { budgetTransactions } = await import("@/lib/db/domain-schema");
    const { and, eq } = await import("drizzle-orm");
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { splitBudgetTransaction } = await import(
      "@/lib/captain/budget/budget-split"
    );
    const { autoBookOpenCashWithdrawals, setCashAutoCategory } = await import(
      "@/lib/captain/budget/budget-cash-auto-book"
    );
    const prevFlag = process.env.PORTEMONNAIE_COMING_ENABLED;
    process.env.PORTEMONNAIE_COMING_ENABLED = "true";
    try {
      const user = await helpers.registerEphemeralCaptain("dw2-flag");
      users.push(user.id);
      const me = { kind: "me" } as const;
      await setCashAutoCategory(user.id, true);
      const { slip } = await setupOpenWithdrawal(user.id);
      expect((await autoBookOpenCashWithdrawals(user.id)).booked).toBe(1);
      const booked = await loadCashOverview(user.id, me);
      const walletAfterAuto = booked.wallets[0]?.balance;
      const row = booked.open.find((r) => r.budgetTransactionId === slip);
      expect(row?.autoRest).toBe(true);
      expect(row?.amount).toBe(120);
      expect(row?.existingParts).toEqual([]);
      // Re-running auto-book never touches an autoRest row.
      expect((await autoBookOpenCashWithdrawals(user.id)).booked).toBe(0);
      // What CashSplitSheet sends for an autoRest row.
      await splitBudgetTransaction(
        user.id,
        slip,
        {
          mode: "replace",
          parts: [{ amount: 75, category: "Groceries", notes: null }],
          remainderCategory: "cash_spent",
        },
        me,
      );
      const legs = await withUserDb(user.id, (db) =>
        db
          .select({
            category: budgetTransactions.category,
            amount: budgetTransactions.amount,
          })
          .from(budgetTransactions)
          .where(
            and(
              eq(budgetTransactions.splitParentId, slip),
              eq(budgetTransactions.splitRole, "leg"),
            ),
          ),
      );
      expect(
        legs.map((leg) => [leg.category, Math.abs(Number(leg.amount))]).sort(),
      ).toEqual([
        ["Groceries", 75],
        ["cash_spent", 45],
      ]);
      const after = await loadCashOverview(user.id, me);
      expect(after.wallets[0]?.balance).toBe(walletAfterAuto);
      const rest = after.open.find((r) => r.budgetTransactionId === slip);
      expect(rest?.amount).toBe(45);
      expect(after.openTotal).toBe(45);
      expect(rest?.existingParts).toEqual([
        { amount: 75, category: "Groceries", notes: null },
      ]);
      expect((await autoBookOpenCashWithdrawals(user.id)).booked).toBe(0);
    } finally {
      if (prevFlag === undefined)
        delete process.env.PORTEMONNAIE_COMING_ENABLED;
      else process.env.PORTEMONNAIE_COMING_ENABLED = prevFlag;
    }
  }, 60_000);

  it("S3 F5 stack: 120 → 45 → +30 → undo = only 30 gone (wallet 75) → undo = open 120; one path for toast/sheet/Verlauf", async () => {
    const helpers = await import("@/test/db/integration-helpers");
    const { withUserDb } = await import("@/lib/db");
    const { budgetTransactions } = await import("@/lib/db/domain-schema");
    const { and, eq } = await import("drizzle-orm");
    const { loadCashOverview } = await import(
      "@/lib/captain/budget/budget-cash-wallet"
    );
    const { cashSplitAppend, undoLastCashSplit } = await import(
      "@/lib/captain/budget/budget-cash-split-stack"
    );
    const { BUDGET_ACCOUNT_TRANSFER_CATEGORY } = await import(
      "@/lib/captain/budget/budget-categories-shared"
    );
    const prevFlag = process.env.PORTEMONNAIE_COMING_ENABLED;
    process.env.PORTEMONNAIE_COMING_ENABLED = "true";
    try {
      const user = await helpers.registerEphemeralCaptain("undo-stack");
      users.push(user.id);
      const me = { kind: "me" } as const;
      const { slip } = await setupOpenWithdrawal(user.id);
      const step = (amount: number, category: string) =>
        cashSplitAppend(
          user.id,
          slip,
          {
            mode: "append",
            parts: [{ amount, category, notes: null }],
            remainderCategory: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
          },
          me,
        );
      const lines = () =>
        withUserDb(user.id, (db) =>
          db
            .select({
              category: budgetTransactions.category,
              amount: budgetTransactions.amount,
            })
            .from(budgetTransactions)
            .where(
              and(
                eq(budgetTransactions.splitParentId, slip),
                eq(budgetTransactions.splitRole, "leg"),
              ),
            ),
        ).then((legs) =>
          legs
            .filter((leg) => leg.category !== BUDGET_ACCOUNT_TRANSFER_CATEGORY)
            .map((leg) => [leg.category, Math.abs(Number(leg.amount))])
            .sort(),
        );
      const wallet = async () =>
        (await loadCashOverview(user.id, me)).wallets[0]?.balance;
      await step(45, "Groceries");
      await step(30, "Transport");
      expect(await wallet()).toBe(45);
      // Undo 1: only split 2 goes.
      expect(await undoLastCashSplit(user.id, slip, me)).toEqual({
        undone: "step",
        linesLeft: 1,
      });
      expect(await wallet()).toBe(75);
      expect(await lines()).toEqual([["Groceries", 45]]);
      const mid = await loadCashOverview(user.id, me);
      expect(mid.open.find((r) => r.budgetTransactionId === slip)?.amount).toBe(
        75,
      );
      // Undo 2: split 1 goes, withdrawal open again.
      expect(await undoLastCashSplit(user.id, slip, me)).toEqual({
        undone: "unsplit",
        linesLeft: 0,
      });
      expect(await wallet()).toBe(120);
      expect(await lines()).toEqual([]);
      const open = await loadCashOverview(user.id, me);
      expect(
        open.open.find((r) => r.budgetTransactionId === slip)?.amount,
      ).toBe(120);
      // Undo 3: nothing left, no effect.
      expect((await undoLastCashSplit(user.id, slip, me)).undone).toBe("none");
      expect(await wallet()).toBe(120);
      // Re-split after a full undo starts a fresh stack.
      await step(20, "Groceries");
      expect((await undoLastCashSplit(user.id, slip, me)).undone).toBe(
        "unsplit",
      );
      expect(await wallet()).toBe(120);
    } finally {
      if (prevFlag === undefined)
        delete process.env.PORTEMONNAIE_COMING_ENABLED;
      else process.env.PORTEMONNAIE_COMING_ENABLED = prevFlag;
    }
  }, 60_000);
});
