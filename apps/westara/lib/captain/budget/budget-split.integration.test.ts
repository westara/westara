import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { withUserDb } from "@/lib/db";
import { budgetTransactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

function isPostgresCheckViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let i = 0; i < 6; i += 1) {
    if (!current || typeof current !== "object") return false;
    if ((current as { code?: string }).code === "23514") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

function isPostgresUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let i = 0; i < 6; i += 1) {
    if (!current || typeof current !== "object") return false;
    if ((current as { code?: string }).code === "23505") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

describe.skipIf(!hasDb)("budget_transactions split schema", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  it("inserts two legs with NULL import_hash and rejects a hashed leg", async () => {
    const captain = await registerEphemeralCaptain("split-schema");
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `vitest-split-${Date.now()}`,
    );

    const identityId = await withUserDb(captain.id, async (db) => {
      const [identity] = await db
        .insert(budgetTransactions)
        .values({
          userId: captain.id,
          accountId,
          date: "2026-09-01",
          payee: "Amazon",
          amount: "87.43",
          flow: "expense",
          category: "Other",
          importHash: `bankcsv:split-schema:${Date.now()}`,
          splitRole: "identity",
        })
        .returning({ id: budgetTransactions.id });
      return identity.id;
    });

    await withUserDb(captain.id, async (db) => {
      const inserted = await db
        .insert(budgetTransactions)
        .values([
          {
            userId: captain.id,
            accountId,
            date: "2026-09-01",
            payee: "Amazon",
            amount: "40.00",
            flow: "expense",
            category: "Groceries",
            importHash: null,
            splitRole: "leg",
            splitParentId: identityId,
          },
          {
            userId: captain.id,
            accountId,
            date: "2026-09-01",
            payee: "Amazon",
            amount: "47.43",
            flow: "expense",
            category: "Household",
            importHash: null,
            splitRole: "leg",
            splitParentId: identityId,
          },
        ])
        .returning({ id: budgetTransactions.id });
      expect(inserted).toHaveLength(2);
    });

    await withUserDb(captain.id, async (db) => {
      await expect(
        db.insert(budgetTransactions).values({
          userId: captain.id,
          accountId,
          date: "2026-09-01",
          payee: "Amazon",
          amount: "10.00",
          flow: "expense",
          category: "Groceries",
          importHash: `bankcsv:leg-hash:${Date.now()}`,
          splitRole: "leg",
          splitParentId: identityId,
        }),
      ).rejects.toSatisfy((error: unknown) => isPostgresCheckViolation(error));
    });
  });

  it("still unique-rejects a second identity with the same import_hash", async () => {
    const captain = await registerEphemeralCaptain("split-unique");
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `vitest-split-u-${Date.now()}`,
    );
    const importHash = `bankcsv:split-unique:${Date.now()}`;

    await withUserDb(captain.id, async (db) => {
      await db.insert(budgetTransactions).values({
        userId: captain.id,
        accountId,
        date: "2026-09-01",
        payee: "Amazon",
        amount: "12.00",
        flow: "expense",
        category: "Other",
        importHash,
      });
      await expect(
        db.insert(budgetTransactions).values({
          userId: captain.id,
          accountId,
          date: "2026-09-01",
          payee: "Amazon",
          amount: "12.00",
          flow: "expense",
          category: "Other",
          importHash,
        }),
      ).rejects.toSatisfy((error: unknown) => isPostgresUniqueViolation(error));
    });
  });
});

describe.skipIf(!hasDb)("budget transaction split persist", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  it("splits, replaces, unsplits, and freezes identity amount", async () => {
    const { isDomainErrorCode } = await import("@/lib/api/domain-error-shared");
    const {
      getBudgetSplitGroup,
      splitBudgetTransaction,
      unsplitBudgetTransaction,
    } = await import("@/lib/captain/budget/budget-split");
    const {
      createBudgetTransaction,
      deleteBudgetTransaction,
      getBudgetTransaction,
      getBudgetTransactions,
      updateBudgetTransaction,
    } = await import("@/lib/captain/budget/budget-transactions");

    const captain = await registerEphemeralCaptain("split-persist");
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `vitest-split-p-${Date.now()}`,
    );
    const importHash = `bankcsv:split-persist:${Date.now()}`;
    const created = await createBudgetTransaction(captain.id, {
      date: "2026-09-01",
      payee: "Amazon",
      amount: 87.43,
      flow: "expense",
      category: "Other",
      accountId,
      importHash,
    });

    const first = await splitBudgetTransaction(captain.id, created.id, {
      parts: [
        { amount: 41.2, category: "Groceries" },
        { amount: 28.9, category: "Home & Repairs" },
      ],
      remainderCategory: "Clothing",
      remainderNotes: "amazon_unassigned",
    });
    expect(first.identity.amount).toBe(87.43);
    expect(first.identity.importHash).toBe(importHash);
    expect(first.identity.splitRole).toBe("identity");
    expect(first.identity.userId).toBe(captain.id);
    expect(first.legs).toHaveLength(3);
    expect(
      first.legs.reduce((sum, leg) => sum + Math.round(leg.amount * 100), 0),
    ).toBe(8743);
    const hydrated = await getBudgetSplitGroup(captain.id, created.id);
    expect(hydrated?.legs.map((leg) => leg.category)).toEqual([
      "Groceries",
      "Home & Repairs",
      "Clothing",
    ]);
    expect(hydrated?.legs[hydrated.legs.length - 1]?.notes).toBe(
      "amazon_unassigned",
    );
    const rawRemainder = await withUserDb(captain.id, async (db) => {
      const [leg] = await db
        .select({ notes: budgetTransactions.notes })
        .from(budgetTransactions)
        .where(eq(budgetTransactions.id, hydrated?.legs.at(-1)?.id ?? ""));
      return leg?.notes ?? null;
    });
    expect(
      rawRemainder === "amazon_unassigned" ||
        Boolean(rawRemainder?.startsWith("enc:book:v1:")),
    ).toBe(true);

    const inbox = await getBudgetTransactions(captain.id, {
      year: 2026,
      month: 9,
    });
    expect(inbox.some((row) => row.id === created.id)).toBe(false);
    expect(inbox.filter((row) => row.splitRole === "leg")).toHaveLength(3);
    expect(
      inbox
        .filter((row) => row.splitParentId === created.id)
        .every((row) => (row.splitLegCount ?? 0) >= 2),
    ).toBe(true);

    await expect(
      updateBudgetTransaction(captain.id, created.id, { amount: 10 }),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "SPLIT_FROZEN"),
    );

    const aLeg = first.legs[0];
    expect(aLeg).toBeTruthy();
    await expect(
      deleteBudgetTransaction(captain.id, aLeg?.id ?? ""),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "SPLIT_LEG_DELETE"),
    );

    const replaced = await splitBudgetTransaction(captain.id, created.id, {
      parts: [{ amount: 40, category: "Groceries" }],
      remainderCategory: "Home & Repairs",
    });
    expect(replaced.legs).toHaveLength(2);
    expect(replaced.identity.importHash).toBe(importHash);

    const unsplit = await unsplitBudgetTransaction(captain.id, created.id);
    expect(unsplit.splitRole).toBeNull();
    expect(unsplit.category).toBe("Other");
    expect(unsplit.amount).toBe(87.43);
    expect(unsplit.importHash).toBe(importHash);

    const goneLeg = await getBudgetTransaction(captain.id, aLeg?.id ?? "");
    expect(goneLeg).toBeNull();

    const again = await splitBudgetTransaction(captain.id, created.id, {
      parts: [{ amount: 20, category: "Groceries" }],
      remainderCategory: "Clothing",
    });
    const deleted = await deleteBudgetTransaction(captain.id, created.id);
    expect(deleted?.id).toBe(created.id);
    expect(
      await getBudgetTransaction(captain.id, again.legs[0]?.id ?? ""),
    ).toBeNull();
  });

  it("rejects one part and leaves the booking unsplit", async () => {
    const { isDomainErrorCode } = await import("@/lib/api/domain-error-shared");
    const { splitBudgetTransaction } = await import(
      "@/lib/captain/budget/budget-split"
    );
    const { createBudgetTransaction, getBudgetTransaction } = await import(
      "@/lib/captain/budget/budget-transactions"
    );

    const captain = await registerEphemeralCaptain("split-one-part");
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `vitest-split-1-${Date.now()}`,
    );
    const created = await createBudgetTransaction(captain.id, {
      date: "2026-09-02",
      payee: "Amazon",
      amount: 50,
      flow: "expense",
      category: "Other",
      accountId,
    });
    await expect(
      splitBudgetTransaction(captain.id, created.id, {
        parts: [],
        remainderCategory: "Other",
      }),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "SPLIT_INVALID"),
    );
    const still = await getBudgetTransaction(captain.id, created.id);
    expect(still?.splitRole ?? null).toBeNull();
  });

  it("refuses income and a disabled kill-switch, and still unsplits", async () => {
    const { isDomainErrorCode } = await import("@/lib/api/domain-error-shared");
    const { splitBudgetTransaction, unsplitBudgetTransaction } = await import(
      "@/lib/captain/budget/budget-split"
    );
    const { createBudgetTransaction } = await import(
      "@/lib/captain/budget/budget-transactions"
    );

    const captain = await registerEphemeralCaptain("split-refuse");
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `vitest-split-r-${Date.now()}`,
    );
    const income = await createBudgetTransaction(captain.id, {
      date: "2026-09-02",
      payee: "Salary",
      amount: 100,
      flow: "income",
      category: "Salary — Full-time",
      accountId,
    });
    await expect(
      splitBudgetTransaction(captain.id, income.id, {
        parts: [{ amount: 40, category: "Salary — Full-time" }],
        remainderCategory: "Other",
      }),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "SPLIT_NOT_EXPENSE"),
    );

    const expense = await createBudgetTransaction(captain.id, {
      date: "2026-09-02",
      payee: "Amazon",
      amount: 50,
      flow: "expense",
      category: "Other",
      accountId,
    });
    await splitBudgetTransaction(captain.id, expense.id, {
      parts: [{ amount: 20, category: "Groceries" }],
      remainderCategory: "Home & Repairs",
    });

    const prev = process.env.ACTUALS_SPLIT_ENABLED;
    process.env.ACTUALS_SPLIT_ENABLED = "false";
    try {
      await expect(
        splitBudgetTransaction(captain.id, expense.id, {
          parts: [{ amount: 20, category: "Groceries" }],
          remainderCategory: "Home & Repairs",
        }),
      ).rejects.toSatisfy((err: unknown) =>
        isDomainErrorCode(err, "SPLIT_DISABLED"),
      );
      const unsplit = await unsplitBudgetTransaction(captain.id, expense.id);
      expect(unsplit.splitRole).toBeNull();
    } finally {
      if (prev === undefined) delete process.env.ACTUALS_SPLIT_ENABLED;
      else process.env.ACTUALS_SPLIT_ENABLED = prev;
    }
  });
});
