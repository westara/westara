import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import {
  createBudgetTransaction,
  deleteBudgetTransaction,
} from "@/lib/captain/budget/budget-transactions";
import {
  readContractEvidenceFingerprint,
  reconcileLiveContractEvidenceIfChanged,
} from "@/lib/captain/contracts/contracts-bookings";
import { createContractEvidenceRunCache } from "@/lib/captain/contracts/contracts-evidence-shared";
import { persistHouseholdContract } from "@/lib/captain/contracts/contracts-persist";
import { withOwnerDb, withUserDb } from "@/lib/db";
import { budgetTransactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("contract evidence fingerprint", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  it("holds while nothing changes and moves on insert, edit and delete", async () => {
    const captain = await registerEphemeralCaptain("contract-evidence-fp");
    userIds.push(captain.id);
    const userId = captain.id;
    const now = new Date("2026-03-15T12:00:00Z");
    const read = () =>
      withUserDb(userId, (db) =>
        readContractEvidenceFingerprint(db, userId, now),
      );

    const accountId = await createBankCashAccount(
      userId,
      `vitest-fp-${Date.now()}`,
    );
    const first = await createBudgetTransaction(userId, {
      date: "2026-03-01",
      payee: "Vitest Gym",
      amount: 29.9,
      category: "Entertainment & Sport",
      flow: "expense",
      accountId,
    });
    const second = await createBudgetTransaction(userId, {
      date: "2026-03-02",
      payee: "Vitest Stream",
      amount: 12.99,
      category: "Subscriptions",
      flow: "expense",
      accountId,
    });

    const settled = await read();
    expect(await read()).toBe(settled);

    // An edit to the older row, dated before the newest change, still moves it.
    await withOwnerDb(async (db) => {
      await db
        .update(budgetTransactions)
        .set({ amount: "31.90", updatedAt: new Date("2020-01-01T00:00:00Z") })
        .where(eq(budgetTransactions.id, first.id));
    });
    const edited = await read();
    expect(edited).not.toBe(settled);

    await deleteBudgetTransaction(userId, second.id);
    const deleted = await read();
    expect(deleted).not.toBe(edited);
    expect(await read()).toBe(deleted);

    // The window start is part of it: another day runs the attach again.
    const nextDay = await withUserDb(userId, (db) =>
      readContractEvidenceFingerprint(
        db,
        userId,
        new Date("2026-03-16T12:00:00Z"),
      ),
    );
    expect(nextDay).not.toBe(deleted);
  });

  it("skips an unchanged book and attaches a booking added after a run", async () => {
    const captain = await registerEphemeralCaptain("contract-evidence-skip");
    userIds.push(captain.id);
    const userId = captain.id;
    const runs = createContractEvidenceRunCache();
    const daysAgo = (days: number) =>
      new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
    // As the page does: run in a transaction, remember only after it commits.
    const visit = async () => {
      const settled = await withUserDb(userId, (db) =>
        reconcileLiveContractEvidenceIfChanged(db, userId, runs),
      );
      if (settled) runs.remember(userId, settled);
      return settled;
    };
    const contractOf = async (id: string) =>
      withOwnerDb(async (db) => {
        const [row] = await db
          .select({ contractId: budgetTransactions.contractId })
          .from(budgetTransactions)
          .where(eq(budgetTransactions.id, id));
        return row?.contractId ?? null;
      });

    const accountId = await createBankCashAccount(
      userId,
      `vitest-skip-${Date.now()}`,
    );
    const contract = await withUserDb(userId, (db) =>
      persistHouseholdContract(db, userId, {
        displayName: "Vitest Fitnessstudio",
        lastAmount: 29.9,
        category: "Entertainment & Sport",
      }),
    );
    const first = await createBudgetTransaction(userId, {
      date: daysAgo(40),
      payee: "Vitest Fitnessstudio",
      amount: 29.9,
      category: "Entertainment & Sport",
      flow: "expense",
      accountId,
    });

    // First visit attaches; its own write moves the book, so the second runs
    // once more and the third, with nothing new, skips.
    expect(await visit()).not.toBeNull();
    expect(await contractOf(first.id)).toBe(contract.id);
    expect(await visit()).not.toBeNull();
    expect(await visit()).toBeNull();

    const later = await createBudgetTransaction(userId, {
      date: daysAgo(10),
      payee: "Vitest Fitnessstudio",
      amount: 29.9,
      category: "Entertainment & Sport",
      flow: "expense",
      accountId,
    });
    expect(await contractOf(later.id)).toBeNull();
    expect(await visit()).not.toBeNull();
    expect(await contractOf(later.id)).toBe(contract.id);
  });
});
