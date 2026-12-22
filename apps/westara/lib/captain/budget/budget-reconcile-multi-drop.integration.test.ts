/**
 * One keep, two reconcile drops on real Postgres. The
 * second accept keeps the keep's pair id, so the first drop stays a sound
 * twin. Restore un-clears every drop of that pair id and frees the keep;
 * the keep category reverts from the drop that recorded the Autopilot change.
 * S2-5: a keep that is later dropped re-homes its earlier drops.
 * Self-skips without DATABASE_URL. Synthetic data only (2030, SYNTH).
 */
import { eq, inArray } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/captain/fleet/invalidate-fleet-caches", () => ({
  revalidateFleetBridgeCachesForActorAndOwner: vi.fn(async () => {}),
}));

import { loadClearedTwinPartners } from "@/lib/captain/budget/budget-actuals-cleared-twin";
import { budgetActualsClearedTwinStillCovers } from "@/lib/captain/budget/budget-actuals-cleared-twin-shared";
import { createBudgetRule } from "@/lib/captain/budget/budget-rules";
import {
  acceptBudgetReconcilePairs,
  createBudgetTransaction,
  restoreBudgetReconcilePairs,
} from "@/lib/captain/budget/budget-transactions";
import { withUserDb } from "@/lib/db";
import { budgetTransactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const DATE = "2030-04-09";
const AMOUNT = 23.45;

describe.skipIf(!hasDb)("reconcile: one keep, two drops (S2-4)", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) await deleteTestUser(userId);
  });

  async function seed(label: string) {
    const captain = await registerEphemeralCaptain(label);
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `${label}-${Date.now()}`,
      { name: "SYNTH Kreditkartenkonto" },
    );
    const manual = (payee: string) =>
      createBudgetTransaction(captain.id, {
        date: DATE,
        payee,
        amount: AMOUNT,
        flow: "expense",
        category: "Groceries",
        accountId,
      });
    const drop1 = await manual("SYNTH SHOP");
    const drop2 = await manual("SYNTH SHOP");
    const keep = await createBudgetTransaction(captain.id, {
      date: DATE,
      payee: "SYNTH SHOP MARKT",
      amount: AMOUNT,
      flow: "expense",
      category: "Groceries",
      accountId,
      importHash: `bankcsv:synth-multi-drop-${Date.now()}`,
    });
    return { userId: captain.id, accountId, keep, drop1, drop2 };
  }

  async function load(userId: string, ids: string[]) {
    const rows = await withUserDb(userId, (db) =>
      db
        .select()
        .from(budgetTransactions)
        .where(inArray(budgetTransactions.id, ids)),
    );
    return new Map(rows.map((row) => [row.id, row]));
  }

  it("both drops stay sound twins; restore frees the whole group", async () => {
    const { userId, keep, drop1, drop2 } = await seed("reconcile-multi");
    await createBudgetRule(userId, {
      payeeContains: "SYNTH SHOP",
      category: "Restaurants",
      flow: "expense",
    });

    const first = await acceptBudgetReconcilePairs(userId, {
      pairs: [{ keepId: keep.id, dropId: drop1.id }],
    });
    const pairId = first.find((row) => row.id === keep.id)?.transferPairId;
    expect(pairId).toBeTruthy();
    expect(first.find((row) => row.id === keep.id)?.category).toBe(
      "Restaurants",
    );

    await acceptBudgetReconcilePairs(userId, {
      pairs: [{ keepId: keep.id, dropId: drop2.id }],
    });

    const after = await load(userId, [keep.id, drop1.id, drop2.id]);
    const k = after.get(keep.id);
    const d1 = after.get(drop1.id);
    const d2 = after.get(drop2.id);
    expect(k?.transferPairId).toBe(pairId);
    expect(k?.cleared).toBe(false);
    expect(d1?.transferPairId).toBe(pairId);
    expect(d2?.transferPairId).toBe(pairId);
    expect(d1?.cleared).toBe(true);
    expect(d2?.cleared).toBe(true);
    expect(d1?.importHash).toBeTruthy();
    expect(d2?.importHash).toBeTruthy();
    expect(d1?.importHash).not.toBe(d2?.importHash);

    const rows = [d1, d2].filter((row) => row !== undefined);
    const partners = await withUserDb(userId, (db) =>
      loadClearedTwinPartners(db, [userId], rows),
    );
    for (const row of rows) {
      expect(budgetActualsClearedTwinStillCovers(row, partners)).toBe(true);
    }

    // Reconciling an already hidden drop again is a no-op (no new rows).
    await expect(
      acceptBudgetReconcilePairs(userId, {
        pairs: [{ keepId: keep.id, dropId: drop1.id }],
      }),
    ).rejects.toMatchObject({ code: "INVALID_RECONCILE_PAIR" });
    const again = await load(userId, [keep.id, drop1.id, drop2.id]);
    expect(again.get(keep.id)?.transferPairId).toBe(pairId);
    expect(again.get(drop1.id)?.importHash).toBe(d1?.importHash);

    const restored = await restoreBudgetReconcilePairs(userId, {
      pairIds: [pairId as string],
    });
    expect(restored).toHaveLength(3);
    const done = await load(userId, [keep.id, drop1.id, drop2.id]);
    for (const id of [keep.id, drop1.id, drop2.id]) {
      expect(done.get(id)?.cleared).toBe(false);
      expect(done.get(id)?.transferPairId).toBeNull();
    }
    // Manual drops lose the synthetic reconcile hash again.
    expect(done.get(drop1.id)?.importHash).toBeNull();
    expect(done.get(drop2.id)?.importHash).toBeNull();
    expect(done.get(keep.id)?.importHash).toBe(keep.importHash);
    expect(done.get(keep.id)?.category).toBe("Groceries");
  }, 90_000);

  it("S2-5: a keep later dropped onto another keep brings its earlier drop along", async () => {
    const { userId, accountId, keep, drop1 } = await seed("reconcile-rehome");
    const first = await acceptBudgetReconcilePairs(userId, {
      pairs: [{ keepId: keep.id, dropId: drop1.id }],
    });
    const oldPairId = first.find((row) => row.id === keep.id)?.transferPairId;
    expect(oldPairId).toBeTruthy();

    // The same spend arrives again from Open Banking; the CSV keep is dropped.
    const live = await createBudgetTransaction(userId, {
      date: DATE,
      payee: "SYNTH SHOP MARKT",
      amount: AMOUNT,
      flow: "expense",
      category: "Groceries",
      accountId,
      importHash: `bankais:synth:PA:1:tx-rehome-${Date.now()}`,
    });
    const second = await acceptBudgetReconcilePairs(userId, {
      pairs: [{ keepId: live.id, dropId: keep.id }],
    });
    const newPairId = second.find((row) => row.id === live.id)?.transferPairId;
    expect(newPairId).toBeTruthy();
    expect(newPairId).not.toBe(oldPairId);

    const after = await load(userId, [live.id, keep.id, drop1.id]);
    expect(after.get(live.id)?.cleared).toBe(false);
    expect(after.get(keep.id)?.cleared).toBe(true);
    expect(after.get(keep.id)?.transferPairId).toBe(newPairId);
    // Not orphaned on the old pair id.
    expect(after.get(drop1.id)?.cleared).toBe(true);
    expect(after.get(drop1.id)?.transferPairId).toBe(newPairId);

    const restored = await restoreBudgetReconcilePairs(userId, {
      pairIds: [newPairId as string],
    });
    expect(restored).toHaveLength(3);
    const done = await load(userId, [live.id, keep.id, drop1.id]);
    for (const id of [live.id, keep.id, drop1.id]) {
      expect(done.get(id)?.cleared).toBe(false);
      expect(done.get(id)?.transferPairId).toBeNull();
    }
  }, 90_000);

  it("a keep that already pairs a transfer leg is not merged into it", async () => {
    const { userId, accountId, keep, drop1 } = await seed("reconcile-leg");
    const leg = await createBudgetTransaction(userId, {
      date: DATE,
      payee: "SYNTH UMBUCHUNG",
      amount: AMOUNT,
      flow: "income",
      category: "Other",
      accountId,
    });
    const legPair = "00000000-0000-4000-8000-0000000000b1";
    await withUserDb(userId, (db) =>
      db
        .update(budgetTransactions)
        .set({ transferPairId: legPair })
        .where(inArray(budgetTransactions.id, [keep.id, leg.id])),
    );
    const out = await acceptBudgetReconcilePairs(userId, {
      pairs: [{ keepId: keep.id, dropId: drop1.id }],
    });
    const pairId = out.find((row) => row.id === keep.id)?.transferPairId;
    expect(pairId).toBeTruthy();
    expect(pairId).not.toBe(legPair);
    const [legAfter] = await withUserDb(userId, (db) =>
      db
        .select()
        .from(budgetTransactions)
        .where(eq(budgetTransactions.id, leg.id)),
    );
    expect(legAfter?.transferPairId).toBe(legPair);
  }, 60_000);
});
