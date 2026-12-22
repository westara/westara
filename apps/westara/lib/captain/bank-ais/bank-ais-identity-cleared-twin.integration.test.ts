/**
 * Open Banking identity skip vs hidden twins on real Postgres
 * (S2-1). A reminted Holen line (same booking, new vendor ids) is a duplicate
 * of a cleared Holen row only while that row is a sound twin (visible
 * reconcile partner on the same account). Cross-account and orphan drops
 * no longer hide it, on the sync categorize index and on a single create.
 * Self-skips without DATABASE_URL. Synthetic data only (2030, SYNTH).
 */
import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/captain/fleet/invalidate-fleet-caches", () => ({
  revalidateFleetBridgeCachesForActorAndOwner: vi.fn(async () => {}),
}));

import { loadAisIdentitySkipIndex } from "@/lib/captain/bank-ais/bank-ais-skip-hash-lookup";
import {
  budgetActualsAisIdentityImportShouldSkip,
  budgetActualsSoftIdentityKey,
} from "@/lib/captain/budget/budget-actuals-identity-shared";
import { createBudgetTransaction } from "@/lib/captain/budget/budget-transactions";
import { withServiceDb, withUserDb } from "@/lib/db";
import { budgetTransactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const DATE = "2030-03-14";
const KEEP_DATE = "2030-03-02";
const AMOUNT = 12.34;
const PAYEE = "SYNTH SHOP KARTENZAHLUNG EREF: 00000000042";
const STORED_HASH = "bankais:finapi:PA:1000001:2000001";
const REMINT_HASH = "bankais:finapi:PA:1000002:2000002";

type Partner = "sound" | "cross" | "orphan";

describe.skipIf(!hasDb)("AIS identity skip vs hidden twins (S2-1)", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) await deleteTestUser(userId);
  });

  async function seed(label: string, partner: Partner) {
    const captain = await registerEphemeralCaptain(label);
    userIds.push(captain.id);
    const stamp = Date.now();
    const card = await createBankCashAccount(
      captain.id,
      `${label}-c-${stamp}`,
      {
        name: "SYNTH Kreditkartenkonto",
      },
    );
    const giro = await createBankCashAccount(
      captain.id,
      `${label}-g-${stamp}`,
      {
        name: "SYNTH Girokonto",
      },
    );
    await createBudgetTransaction(captain.id, {
      date: DATE,
      payee: PAYEE,
      amount: AMOUNT,
      flow: "expense",
      category: "Other",
      accountId: card,
      importHash: STORED_HASH,
    });
    const pairId = randomUUID();
    if (partner !== "orphan") {
      const keep = await createBudgetTransaction(captain.id, {
        date: KEEP_DATE,
        payee: "SYNTH KEEP",
        amount: 99.99,
        flow: "expense",
        category: "Other",
        accountId: partner === "cross" ? giro : card,
      });
      await withUserDb(captain.id, (db) =>
        db
          .update(budgetTransactions)
          .set({ transferPairId: pairId })
          .where(eq(budgetTransactions.id, keep.id)),
      );
    }
    await withUserDb(captain.id, (db) =>
      db
        .update(budgetTransactions)
        .set({ cleared: true, transferPairId: pairId })
        .where(
          and(
            eq(budgetTransactions.userId, captain.id),
            eq(budgetTransactions.importHash, STORED_HASH),
          ),
        ),
    );
    return { userId: captain.id, card };
  }

  /** Same check as `existingAisSkipHashes` in bank-ais-sync-categorize.ts. */
  async function syncLineSkips(userId: string, card: string) {
    const index = await withServiceDb((db) =>
      loadAisIdentitySkipIndex(db, userId, [{ accountId: card, date: DATE }]),
    );
    const ident = budgetActualsSoftIdentityKey({
      accountId: card,
      date: DATE,
      amount: AMOUNT,
      flow: "expense",
    });
    return budgetActualsAisIdentityImportShouldSkip({
      incomingHash: REMINT_HASH,
      incomingPayee: PAYEE,
      matchPayee: PAYEE,
      incomingAccountId: card,
      existing: (ident && index.rows.get(ident)) || [],
      matchedInBatch: 0,
    });
  }

  function singleCreate(userId: string, card: string) {
    return createBudgetTransaction(userId, {
      date: DATE,
      payee: PAYEE,
      amount: AMOUNT,
      flow: "expense",
      category: "Other",
      accountId: card,
      importHash: REMINT_HASH,
    });
  }

  it("sound same-account twin: the sync line skips and a single create is a duplicate", async () => {
    const { userId, card } = await seed("ais-twin-sound", "sound");
    expect(await syncLineSkips(userId, card)).toBe(true);
    await expect(singleCreate(userId, card)).rejects.toMatchObject({
      code: "DUPLICATE_IMPORT",
    });
  }, 60_000);

  for (const partner of ["cross", "orphan"] as const) {
    it(`${partner} drop: the sync line is fresh and a single create inserts`, async () => {
      const { userId, card } = await seed(`ais-twin-${partner}`, partner);
      expect(await syncLineSkips(userId, card)).toBe(false);
      const created = await singleCreate(userId, card);
      expect(created.importHash).toBe(REMINT_HASH);
      expect(created.cleared).toBe(false);
    }, 60_000);
  }

  it("the exact same stored hash still refuses a single create (cross drop)", async () => {
    const { userId, card } = await seed("ais-twin-exact", "cross");
    await expect(
      createBudgetTransaction(userId, {
        date: DATE,
        payee: PAYEE,
        amount: AMOUNT,
        flow: "expense",
        category: "Other",
        accountId: card,
        importHash: STORED_HASH,
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_IMPORT" });
  }, 60_000);
});
