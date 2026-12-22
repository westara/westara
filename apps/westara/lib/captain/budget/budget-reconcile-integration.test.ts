import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import {
  BUDGET_ROLLUP_ENTRY_KIND,
  BUDGET_ROLLUP_RECURRENCE,
  BUDGET_TRANSACTION_ROLLUP_NOTES,
} from "@/lib/captain/budget/budget-rollup-shared";
import { createBudgetRule } from "@/lib/captain/budget/budget-rules";
import {
  acceptBudgetReconcilePairs,
  createBudgetTransaction,
  deleteBudgetTransaction,
  reconcileBudgetActualsForPeriod,
  restoreBudgetReconcilePairs,
} from "@/lib/captain/budget/budget-transactions";
import { withOwnerDb, withUserDb } from "@/lib/db";
import { budgetEntries, budgetTransactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

const TX_DATE = "2026-07-09";
const AMOUNT = 55.25;

type BudgetEntryRow = {
  id: string;
  year: number;
  month: number;
  category: string;
  flow: string;
  entryKind: string;
  recurrence: string;
  planned: number;
  actual: number;
  notes: string | null;
};

function rollupActualForCategory(
  entries: BudgetEntryRow[],
  year: number,
  month: number,
  category: string,
): number {
  const rollup = entries.find(
    (entry) =>
      entry.year === year &&
      entry.month === month &&
      entry.category === category &&
      entry.flow === "expense" &&
      entry.entryKind === BUDGET_ROLLUP_ENTRY_KIND &&
      entry.recurrence === BUDGET_ROLLUP_RECURRENCE &&
      entry.notes === BUDGET_TRANSACTION_ROLLUP_NOTES,
  );
  return rollup?.actual ?? 0;
}

async function listBudgetEntryRows(userId: string): Promise<BudgetEntryRow[]> {
  return withUserDb(userId, async (db) => {
    const rows = await db.select().from(budgetEntries);
    return rows.map((row) => ({
      id: row.id,
      year: row.year,
      month: row.month,
      category: row.category,
      flow: row.flow,
      entryKind: row.entryKind,
      planned: Number(row.planned),
      actual: Number(row.actual),
      notes: row.notes,
      recurrence: row.recurrence ?? "",
    }));
  });
}

describe.skipIf(!hasDb)("budget reconcile API integration", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  it("accepting a match removes duplicate import from household actuals", async () => {
    const captain = await registerEphemeralCaptain("budget-reconcile");
    userIds.push(captain.id);
    const actorId = captain.id;
    const importHash = `vitest-reconcile-${Date.now()}`;
    const category = "Groceries";

    // Ensure a clean bucket for this ephemeral user (DB may be polluted from other tests/E2E).
    // Writes land on the actor (person-owned), not a household-owner remap.
    await withOwnerDb(async (db) => {
      await db
        .delete(budgetTransactions)
        .where(
          and(
            eq(budgetTransactions.userId, actorId),
            eq(budgetTransactions.category, category),
            eq(budgetTransactions.flow, "expense"),
          ),
        );
      await db
        .delete(budgetEntries)
        .where(
          and(
            eq(budgetEntries.userId, actorId),
            eq(budgetEntries.category, category),
            eq(budgetEntries.flow, "expense"),
            eq(budgetEntries.year, 2026),
            eq(budgetEntries.month, 7),
          ),
        );
    });

    const accountId = await createBankCashAccount(
      actorId,
      `vitest-cash-${Date.now()}`,
    );
    const manual = await createBudgetTransaction(actorId, {
      date: TX_DATE,
      payee: "Vitest REWE",
      amount: AMOUNT,
      category,
      flow: "expense",
      accountId,
    });
    const imported = await createBudgetTransaction(actorId, {
      date: TX_DATE,
      payee: "Vitest REWE Markt",
      amount: AMOUNT,
      category,
      flow: "expense",
      importHash,
      accountId,
    });

    const reconciled = await acceptBudgetReconcilePairs(actorId, {
      pairs: [{ keepId: imported.id, dropId: manual.id }],
    });

    const kept = reconciled.find((row) => row.id === imported.id);
    const dropped = reconciled.find((row) => row.id === manual.id);
    expect(kept?.cleared).toBe(false);
    expect(kept?.transferPairId).toBeTruthy();
    expect(dropped?.cleared).toBe(true);
    expect(dropped?.transferPairId).toBe(kept?.transferPairId);
    expect(dropped?.importHash).toBeTruthy();

    const entriesAfter = await listBudgetEntryRows(actorId);
    const actualAfter = rollupActualForCategory(
      entriesAfter,
      2026,
      7,
      category,
    );
    expect(actualAfter).toBe(AMOUNT);

    const pairId = kept?.transferPairId;
    expect(pairId).toBeTruthy();
    const restored = await restoreBudgetReconcilePairs(actorId, {
      pairIds: [pairId as string],
    });
    expect(restored.find((row) => row.id === imported.id)?.cleared).toBe(false);
    expect(restored.find((row) => row.id === manual.id)?.importHash).toBeNull();
    const actualRestored = rollupActualForCategory(
      await listBudgetEntryRows(actorId),
      2026,
      7,
      category,
    );
    expect(actualRestored).toBe(AMOUNT * 2);

    await deleteBudgetTransaction(actorId, manual.id);
    await deleteBudgetTransaction(actorId, imported.id);
  });

  it("keeping the manual twin still counts the spend once", async () => {
    const captain = await registerEphemeralCaptain("budget-reconcile-flip");
    userIds.push(captain.id);
    const actorId = captain.id;
    const importHash = `vitest-reconcile-flip-${Date.now()}`;
    const category = "Groceries";

    await withOwnerDb(async (db) => {
      await db
        .delete(budgetTransactions)
        .where(
          and(
            eq(budgetTransactions.userId, actorId),
            eq(budgetTransactions.category, category),
            eq(budgetTransactions.flow, "expense"),
          ),
        );
      await db
        .delete(budgetEntries)
        .where(
          and(
            eq(budgetEntries.userId, actorId),
            eq(budgetEntries.category, category),
            eq(budgetEntries.flow, "expense"),
            eq(budgetEntries.year, 2026),
            eq(budgetEntries.month, 7),
          ),
        );
    });

    const accountId = await createBankCashAccount(
      actorId,
      `vitest-cash-flip-${Date.now()}`,
    );
    const manual = await createBudgetTransaction(actorId, {
      date: TX_DATE,
      payee: "Vitest REWE",
      amount: AMOUNT,
      category,
      flow: "expense",
      accountId,
    });
    const imported = await createBudgetTransaction(actorId, {
      date: TX_DATE,
      payee: "Vitest REWE Markt",
      amount: AMOUNT,
      category,
      flow: "expense",
      importHash,
      accountId,
    });

    const reconciled = await acceptBudgetReconcilePairs(actorId, {
      pairs: [{ keepId: manual.id, dropId: imported.id }],
    });

    const kept = reconciled.find((row) => row.id === manual.id);
    const dropped = reconciled.find((row) => row.id === imported.id);
    expect(kept?.cleared).toBe(false);
    expect(kept?.importHash).toBeNull();
    expect(dropped?.cleared).toBe(true);
    expect(dropped?.importHash).toBe(importHash);
    expect(dropped?.transferPairId).toBe(kept?.transferPairId);

    const actualAfter = rollupActualForCategory(
      await listBudgetEntryRows(actorId),
      2026,
      7,
      category,
    );
    expect(actualAfter).toBe(AMOUNT);

    const flipPairId = kept?.transferPairId;
    expect(flipPairId).toBeTruthy();
    const restored = await restoreBudgetReconcilePairs(actorId, {
      pairIds: [flipPairId as string],
    });
    expect(restored.find((row) => row.id === imported.id)?.cleared).toBe(false);
    expect(restored.find((row) => row.id === imported.id)?.importHash).toBe(
      importHash,
    );
    expect(restored.find((row) => row.id === manual.id)?.importHash).toBeNull();

    await deleteBudgetTransaction(actorId, manual.id);
    await deleteBudgetTransaction(actorId, imported.id);
  });

  it("reconcile rejects invalid pairs", async () => {
    const captain = await registerEphemeralCaptain("budget-reconcile-invalid");
    userIds.push(captain.id);
    const actorId = captain.id;
    const category = "Groceries";

    await withOwnerDb(async (db) => {
      await db
        .delete(budgetTransactions)
        .where(
          and(
            eq(budgetTransactions.userId, actorId),
            eq(budgetTransactions.category, category),
            eq(budgetTransactions.flow, "expense"),
          ),
        );
      await db
        .delete(budgetEntries)
        .where(
          and(
            eq(budgetEntries.userId, actorId),
            eq(budgetEntries.category, category),
            eq(budgetEntries.flow, "expense"),
            eq(budgetEntries.year, 2026),
            eq(budgetEntries.month, 7),
          ),
        );
    });

    const accountId = await createBankCashAccount(
      actorId,
      `vitest-cash-solo-${Date.now()}`,
    );
    const solo = await createBudgetTransaction(actorId, {
      date: TX_DATE,
      payee: "Vitest Solo",
      amount: 12.5,
      category,
      flow: "expense",
      accountId,
    });

    await expect(
      acceptBudgetReconcilePairs(actorId, {
        pairs: [{ keepId: solo.id, dropId: solo.id }],
      }),
    ).rejects.toThrow("INVALID_RECONCILE_PAIR");

    await expect(
      restoreBudgetReconcilePairs(actorId, {
        pairIds: ["00000000-0000-4000-8000-000000000099"],
      }),
    ).rejects.toThrow("RECONCILE_RESTORE_NOT_FOUND");

    await expect(
      acceptBudgetReconcilePairs(actorId, {
        pairs: [
          { keepId: solo.id, dropId: solo.id },
          { keepId: solo.id, dropId: solo.id },
        ],
      }),
    ).rejects.toThrow("INVALID_RECONCILE_PAIR");

    await deleteBudgetTransaction(actorId, solo.id);
  });

  it("undo restores the keep category Autopilot changed", async () => {
    const captain = await registerEphemeralCaptain("budget-reconcile-rule");
    userIds.push(captain.id);
    const actorId = captain.id;
    const importHash = `vitest-reconcile-rule-${Date.now()}`;

    await withOwnerDb(async (db) => {
      await db
        .delete(budgetTransactions)
        .where(eq(budgetTransactions.userId, actorId));
      await db
        .delete(budgetEntries)
        .where(
          and(
            eq(budgetEntries.userId, actorId),
            eq(budgetEntries.year, 2026),
            eq(budgetEntries.month, 7),
          ),
        );
    });

    const accountId = await createBankCashAccount(
      actorId,
      `vitest-cash-rule-${Date.now()}`,
    );
    const manual = await createBudgetTransaction(actorId, {
      date: TX_DATE,
      payee: "Vitest REWE",
      amount: AMOUNT,
      category: "Groceries",
      flow: "expense",
      accountId,
    });
    const imported = await createBudgetTransaction(actorId, {
      date: TX_DATE,
      payee: "Vitest REWE Markt",
      amount: AMOUNT,
      category: "Groceries",
      flow: "expense",
      importHash,
      accountId,
    });
    await createBudgetRule(actorId, {
      payeeContains: "REWE",
      category: "Restaurants",
      flow: "expense",
    });

    const reconciled = await acceptBudgetReconcilePairs(actorId, {
      pairs: [{ keepId: imported.id, dropId: manual.id }],
    });
    expect(reconciled.find((row) => row.id === imported.id)?.category).toBe(
      "Restaurants",
    );

    const pairId = reconciled.find(
      (row) => row.id === imported.id,
    )?.transferPairId;
    expect(pairId).toBeTruthy();
    const restored = await restoreBudgetReconcilePairs(actorId, {
      pairIds: [pairId as string],
    });
    expect(restored.find((row) => row.id === imported.id)?.category).toBe(
      "Groceries",
    );

    await deleteBudgetTransaction(actorId, manual.id);
    await deleteBudgetTransaction(actorId, imported.id);
  });

  it("zeros leftover Auto-rollup actuals when the month has no transactions", async () => {
    const captain = await registerEphemeralCaptain("budget-stale-rollup");
    userIds.push(captain.id);
    const actorId = captain.id;

    await withOwnerDb(async (db) => {
      await db.insert(budgetEntries).values({
        userId: actorId,
        year: 2026,
        month: 1,
        category: "Insurance",
        flow: "expense",
        entryKind: BUDGET_ROLLUP_ENTRY_KIND,
        recurrence: BUDGET_ROLLUP_RECURRENCE,
        planned: "0",
        actual: "250.29",
        notes: BUDGET_TRANSACTION_ROLLUP_NOTES,
      });
    });

    const result = await reconcileBudgetActualsForPeriod(actorId, 2026, 1);
    expect(result.buckets).toBeGreaterThan(0);
    expect(result.changed).toBeGreaterThan(0);
    // Nothing left to repair: the page can keep its numbers.
    const again = await reconcileBudgetActualsForPeriod(actorId, 2026, 1);
    expect(again.changed).toBe(0);

    const actualAfter = rollupActualForCategory(
      await listBudgetEntryRows(actorId),
      2026,
      1,
      "Insurance",
    );
    expect(actualAfter).toBe(0);
  });

  it("reconciles the same month twice and creates a row for a new month", async () => {
    const captain = await registerEphemeralCaptain("budget-reconcile-upsert");
    userIds.push(captain.id);
    const actorId = captain.id;
    const category = "Groceries";

    await withOwnerDb(async (db) => {
      await db
        .delete(budgetTransactions)
        .where(eq(budgetTransactions.userId, actorId));
      await db.delete(budgetEntries).where(eq(budgetEntries.userId, actorId));
    });

    const accountId = await createBankCashAccount(
      actorId,
      `vitest-cash-upsert-${Date.now()}`,
    );
    await createBudgetTransaction(actorId, {
      date: "2026-03-02",
      payee: "Vitest March early",
      amount: 20,
      category,
      flow: "expense",
      accountId,
    });
    await createBudgetTransaction(actorId, {
      date: "2026-03-18",
      payee: "Vitest March late",
      amount: 12.5,
      category,
      flow: "expense",
      accountId,
    });

    // Drop the rollup the creates already wrote, so this reconcile must insert.
    // Two days share one unique key. A second insert used to raise 23505.
    await withOwnerDb(async (db) => {
      await db
        .delete(budgetEntries)
        .where(
          and(
            eq(budgetEntries.userId, actorId),
            eq(budgetEntries.year, 2026),
            eq(budgetEntries.month, 3),
          ),
        );
    });

    const firstRun = await reconcileBudgetActualsForPeriod(actorId, 2026, 3);
    expect(firstRun.changed).toBeGreaterThan(0);
    const marchFirst = (await listBudgetEntryRows(actorId)).filter(
      (row) =>
        row.year === 2026 && row.month === 3 && row.category === category,
    );
    expect(marchFirst).toHaveLength(1);
    expect(marchFirst[0]?.actual).toBe(32.5);
    const marchId = marchFirst[0]?.id;
    expect(marchId).toBeTruthy();

    await withOwnerDb(async (db) => {
      await db
        .update(budgetEntries)
        .set({ planned: "40" })
        .where(eq(budgetEntries.id, marchId as string));
    });

    // Only the plan changed: the actuals are current, so nothing to refetch.
    const secondRun = await reconcileBudgetActualsForPeriod(actorId, 2026, 3);
    expect(secondRun.changed).toBe(0);
    const marchSecond = (await listBudgetEntryRows(actorId)).filter(
      (row) =>
        row.year === 2026 && row.month === 3 && row.category === category,
    );
    expect(marchSecond.map((row) => row.id)).toEqual([marchId]);
    expect(marchSecond[0]?.actual).toBe(32.5);
    expect(marchSecond[0]?.planned).toBe(40);

    // A drifted rollup is the one bucket the next visit writes, and it heals.
    await withOwnerDb(async (db) => {
      await db
        .update(budgetEntries)
        .set({ actual: "99" })
        .where(eq(budgetEntries.id, marchId as string));
    });
    const thirdRun = await reconcileBudgetActualsForPeriod(actorId, 2026, 3);
    expect(thirdRun.changed).toBe(1);
    const marchHealed = (await listBudgetEntryRows(actorId)).filter(
      (row) =>
        row.year === 2026 && row.month === 3 && row.category === category,
    );
    expect(marchHealed.map((row) => row.id)).toEqual([marchId]);
    expect(marchHealed[0]?.actual).toBe(32.5);
    expect(marchHealed[0]?.planned).toBe(40);

    await createBudgetTransaction(actorId, {
      date: "2026-04-07",
      payee: "Vitest April",
      amount: 8,
      category,
      flow: "expense",
      accountId,
    });
    await withOwnerDb(async (db) => {
      await db
        .delete(budgetEntries)
        .where(
          and(
            eq(budgetEntries.userId, actorId),
            eq(budgetEntries.year, 2026),
            eq(budgetEntries.month, 4),
          ),
        );
    });

    await reconcileBudgetActualsForPeriod(actorId, 2026, 4);
    const afterApril = await listBudgetEntryRows(actorId);
    const april = afterApril.filter(
      (row) =>
        row.year === 2026 && row.month === 4 && row.category === category,
    );
    const marchAfter = afterApril.filter(
      (row) =>
        row.year === 2026 && row.month === 3 && row.category === category,
    );
    expect(april).toHaveLength(1);
    expect(april[0]?.actual).toBe(8);
    expect(april[0]?.id).not.toBe(marchId);
    expect(marchAfter.map((row) => row.id)).toEqual([marchId]);
    expect(marchAfter[0]?.actual).toBe(32.5);
    expect(marchAfter[0]?.planned).toBe(40);
  });
});
