/**
 * Cash snapshot concurrency on real Postgres (S3-14). Concurrent cash-opening
 * writes serialize on the account row, so the second write re-reads the
 * committed opening and the stale guard sees it. Synthetic data only.
 * Self-skips without DATABASE_URL.
 */
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/captain/fleet/invalidate-fleet-caches", () => ({
  revalidateFleetBridgeCachesForActorAndOwner: vi.fn(async () => {}),
}));

import { and, eq, sql } from "drizzle-orm";

import {
  readCanonicalCashOpeningBalance,
  upsertOpeningBalanceTransaction,
} from "@/lib/captain/fleet/holdings-projection";
import {
  applyCashBalanceSnapshot,
  type CashSnapshotResult,
} from "@/lib/captain/import/cash-snapshot";
import { isCashSnapshotError } from "@/lib/captain/import/cash-snapshot-errors-shared";
import {
  CashSnapshotUndoChangedError,
  undoCashBalanceSnapshot,
} from "@/lib/captain/import/cash-snapshot-undo";
import { signCashSnapshotUndoToken } from "@/lib/captain/import/cash-snapshot-undo-token";
import { withOwnerDb, withUserDb } from "@/lib/db";
import { accounts, transactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const APPLY_OPTS = {
  locale: "de" as const,
  personFilter: { kind: "me" as const },
};

describe.skipIf(!hasDb)("cash snapshot concurrency (S3-14)", () => {
  const userIds: string[] = [];
  afterAll(async () => {
    for (const userId of userIds) await deleteTestUser(userId);
  });

  async function setup(label: string) {
    const captain = await registerEphemeralCaptain(label);
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `${label}-${Date.now()}`,
      { name: "SYNTH Giro" },
    );
    const read = () =>
      withUserDb(captain.id, (db) =>
        readCanonicalCashOpeningBalance(db, captain.id, accountId, "EUR"),
      );
    await applyCashBalanceSnapshot(
      captain.id,
      { accountId, balanceEur: 100, asOfDate: "2030-01-15" },
      APPLY_OPTS,
    );
    return { userId: captain.id, accountId, read };
  }

  /** True while some backend waits on a lock (the pending apply). */
  async function lockWaiterExists(): Promise<boolean> {
    return withOwnerDb(async (db) => {
      const res = await db.execute(
        sql`select 1 from pg_stat_activity
            where datname = current_database()
              and pid <> pg_backend_pid()
              and wait_event_type = 'Lock'`,
      );
      return res.rows.length > 0;
    });
  }

  async function waitUntil(
    cond: () => Promise<boolean>,
    timeoutMs: number,
  ): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (await cond()) return true;
      await new Promise((r) => setTimeout(r, 50));
    }
    return false;
  }

  it("a holder's newer opening committed meanwhile makes the pending older write stale", async () => {
    const { userId, accountId, read } = await setup("conc-holder");

    let release: () => void = () => {};
    const gate = new Promise<void>((r) => {
      release = r;
    });
    let locked: () => void = () => {};
    const lockedP = new Promise<void>((r) => {
      locked = r;
    });

    const holder = withUserDb(userId, async (db) => {
      await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
        .for("update");
      locked();
      await gate;
      await upsertOpeningBalanceTransaction(db, userId, {
        accountId,
        symbol: "EUR",
        quantity: 200,
        avgCost: 1,
        transactionDate: "2030-02-28",
        notes: "SYNTH competing opening",
        fxRate: 1,
        amountBase: 200,
      });
    });
    await lockedP;

    const pending = applyCashBalanceSnapshot(
      userId,
      { accountId, balanceEur: 120, asOfDate: "2030-01-31" },
      APPLY_OPTS,
    );
    const settled = pending.then(
      () => "done" as const,
      () => "done" as const,
    );
    // Deterministic: wait until the apply is blocked on a lock (with the fix,
    // on the account row; without it, on the opening row) or already done.
    const blocked = await Promise.race([
      waitUntil(lockWaiterExists, 15_000),
      settled.then(() => false),
    ]);
    release();
    await holder;

    const outcome = await pending.then(
      () => null,
      (e: unknown) => e,
    );
    // Without the account lock the apply passed the guard on the old opening
    // and overwrote 2030-02-28; with it the guard sees the committed one.
    expect(blocked || outcome !== null).toBe(true);
    expect(isCashSnapshotError(outcome)).toBe(true);
    expect(isCashSnapshotError(outcome) && outcome.code).toBe("staleAsOf");
    expect(await read()).toMatchObject({
      quantity: 200,
      transactionDate: "2030-02-28",
    });
  });

  it("two concurrent snapshots never leave the older one as final state", async () => {
    const { userId, accountId, read } = await setup("conc-race");
    const results = await Promise.allSettled([
      applyCashBalanceSnapshot(
        userId,
        { accountId, balanceEur: 200, asOfDate: "2030-02-28" },
        APPLY_OPTS,
      ),
      applyCashBalanceSnapshot(
        userId,
        { accountId, balanceEur: 120, asOfDate: "2030-01-31" },
        APPLY_OPTS,
      ),
    ]);
    const [newer, older] = results;
    expect(newer.status).toBe("fulfilled");
    if (older.status === "rejected") {
      expect(isCashSnapshotError(older.reason)).toBe(true);
      expect(isCashSnapshotError(older.reason) && older.reason.code).toBe(
        "staleAsOf",
      );
    }
    expect(await read()).toMatchObject({
      quantity: 200,
      transactionDate: "2030-02-28",
    });
  });

  // S3-1: undo vs. writers that touch the opening row without the account lock.
  const UNDO_SECRET = "synthetic-test-secret";
  const UNDO_OPTS = { ...APPLY_OPTS, secret: UNDO_SECRET };

  function undoFor(userId: string, accountId: string, res: CashSnapshotResult) {
    const claims = {
      accountId,
      expected: { balanceEur: res.balanceEur, asOfDate: res.asOfDate },
      previous: res.previous ?? null,
    };
    return {
      ...claims,
      token: signCashSnapshotUndoToken(userId, claims, UNDO_SECRET),
    };
  }

  /**
   * A manual logbook edit: row-locks and updates the opening directly (no
   * account lock), holding the lock while the undo starts.
   */
  async function raceManualEdit(
    userId: string,
    accountId: string,
    patch: { quantity: string; transactionDate?: string },
    undo: () => Promise<unknown>,
  ): Promise<unknown> {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => {
      release = r;
    });
    let locked: () => void = () => {};
    const lockedP = new Promise<void>((r) => {
      locked = r;
    });
    const manual = withUserDb(userId, async (db) => {
      await db
        .update(transactions)
        .set({ ...patch, updatedAt: new Date() })
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, accountId),
            eq(transactions.transactionType, "opening_balance"),
          ),
        );
      locked();
      await gate;
    });
    await lockedP;
    const pending = undo();
    const settled = pending.then(
      () => "done" as const,
      () => "done" as const,
    );
    // The undo takes the account lock, then waits on the opening row.
    const blocked = await Promise.race([
      waitUntil(lockWaiterExists, 15_000),
      settled.then(() => false),
    ]);
    release();
    await manual;
    const outcome = await pending.then(
      () => null,
      (e: unknown) => e,
    );
    expect(blocked || outcome !== null).toBe(true);
    return outcome;
  }

  it("undo (restore) refuses when a manual edit changed the opening meanwhile", async () => {
    const { userId, accountId, read } = await setup("conc-undo-restore");
    const advanced = await applyCashBalanceSnapshot(
      userId,
      { accountId, balanceEur: 150.25, asOfDate: "2030-02-28" },
      APPLY_OPTS,
    );
    expect(advanced.previous).not.toBeNull();
    const outcome = await raceManualEdit(
      userId,
      accountId,
      { quantity: "175", transactionDate: "2030-03-05" },
      () =>
        undoCashBalanceSnapshot(
          userId,
          undoFor(userId, accountId, advanced),
          UNDO_OPTS,
        ),
    );
    expect(outcome).toBeInstanceOf(CashSnapshotUndoChangedError);
    expect(await read()).toMatchObject({
      quantity: 175,
      transactionDate: "2030-03-05",
    });
  });

  it("undo (delete) refuses when a manual edit changed the amount on the same date", async () => {
    const captain = await registerEphemeralCaptain("conc-undo-delete");
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `conc-undo-delete-${Date.now()}`,
      { name: "SYNTH Giro" },
    );
    const created = await applyCashBalanceSnapshot(
      captain.id,
      { accountId, balanceEur: 42.5, asOfDate: "2030-02-28" },
      APPLY_OPTS,
    );
    expect(created.previous).toBeNull();
    const outcome = await raceManualEdit(
      captain.id,
      accountId,
      { quantity: "55" },
      () =>
        undoCashBalanceSnapshot(
          captain.id,
          undoFor(captain.id, accountId, created),
          UNDO_OPTS,
        ),
    );
    expect(outcome).toBeInstanceOf(CashSnapshotUndoChangedError);
    expect(
      await withUserDb(captain.id, (db) =>
        readCanonicalCashOpeningBalance(db, captain.id, accountId, "EUR"),
      ),
    ).toMatchObject({ quantity: 55, transactionDate: "2030-02-28" });
  });

  it("undo refuses when a concurrent snapshot replaced the one it would undo", async () => {
    const { userId, accountId, read } = await setup("conc-undo-apply");
    const advanced = await applyCashBalanceSnapshot(
      userId,
      { accountId, balanceEur: 150.25, asOfDate: "2030-02-28" },
      APPLY_OPTS,
    );

    let release: () => void = () => {};
    const gate = new Promise<void>((r) => {
      release = r;
    });
    let locked: () => void = () => {};
    const lockedP = new Promise<void>((r) => {
      locked = r;
    });
    // The apply's transaction: account lock, then the newer snapshot write
    // (what applyCashBalanceSnapshot does), committed after the undo queued.
    const holder = withUserDb(userId, async (db) => {
      await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
        .for("update");
      locked();
      await gate;
      await upsertOpeningBalanceTransaction(db, userId, {
        accountId,
        symbol: "EUR",
        quantity: 160,
        avgCost: 1,
        transactionDate: "2030-03-05",
        notes: "SYNTH newer snapshot",
        fxRate: 1,
        amountBase: 160,
      });
    });
    await lockedP;
    const pending = undoCashBalanceSnapshot(
      userId,
      undoFor(userId, accountId, advanced),
      UNDO_OPTS,
    );
    const settled = pending.then(
      () => "done" as const,
      () => "done" as const,
    );
    const blocked = await Promise.race([
      waitUntil(lockWaiterExists, 15_000),
      settled.then(() => false),
    ]);
    release();
    await holder;
    const outcome = await pending.then(
      () => null,
      (e: unknown) => e,
    );
    expect(blocked).toBe(true);
    expect(outcome).toBeInstanceOf(CashSnapshotUndoChangedError);
    expect(await read()).toMatchObject({
      quantity: 160,
      transactionDate: "2030-03-05",
    });
  });
});
