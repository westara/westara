/**
 * Auto-Stichtag Undo on real Postgres. The server only undoes what it wrote
 * (signed token, S2-1), re-runs the apply path's account guards, restores
 * the previous snapshot or removes a first one, and refuses when the balance
 * changed. Synthetic data only. Self-skips without DATABASE_URL.
 */
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/captain/fleet/invalidate-fleet-caches", () => ({
  revalidateFleetBridgeCachesForActorAndOwner: vi.fn(async () => {}),
}));

import { eq } from "drizzle-orm";

import { readCanonicalCashOpeningBalance } from "@/lib/captain/fleet/holdings-projection";
import {
  applyCashBalanceSnapshot,
  type CashSnapshotResult,
} from "@/lib/captain/import/cash-snapshot";
import { isCashSnapshotError } from "@/lib/captain/import/cash-snapshot-errors-shared";
import {
  CashSnapshotUndoChangedError,
  CashSnapshotUndoTokenError,
  undoCashBalanceSnapshot,
} from "@/lib/captain/import/cash-snapshot-undo";
import { signCashSnapshotUndoToken } from "@/lib/captain/import/cash-snapshot-undo-token";
import { withUserDb } from "@/lib/db";
import { accounts } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const SECRET = "synthetic-test-secret";
const OPTS = {
  locale: "de" as const,
  personFilter: { kind: "me" as const },
  secret: SECRET,
};
const APPLY_OPTS = {
  locale: "de" as const,
  personFilter: { kind: "me" as const },
};

/** What the route does: sign what the apply wrote and replaced. */
function undoFor(userId: string, accountId: string, res: CashSnapshotResult) {
  const claims = {
    accountId,
    expected: { balanceEur: res.balanceEur, asOfDate: res.asOfDate },
    previous: res.previous ?? null,
  };
  return {
    ...claims,
    token: signCashSnapshotUndoToken(userId, claims, SECRET),
  };
}

describe.skipIf(!hasDb)("auto-Stichtag undo (cash snapshot)", () => {
  const userIds: string[] = [];
  afterAll(async () => {
    for (const userId of userIds) await deleteTestUser(userId);
  });

  async function setup(label: string, name = "SYNTH Giro") {
    const captain = await registerEphemeralCaptain(label);
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `${label}-${Date.now()}`,
      { name },
    );
    const read = () =>
      withUserDb(captain.id, (db) =>
        readCanonicalCashOpeningBalance(db, captain.id, accountId, "EUR"),
      );
    return { userId: captain.id, accountId, read };
  }

  it("restores the previous snapshot, then refuses a second undo", async () => {
    const { userId, accountId, read } = await setup("undo-restore");
    await applyCashBalanceSnapshot(
      userId,
      { accountId, balanceEur: 100, asOfDate: "2030-01-31" },
      APPLY_OPTS,
    );
    const advanced = await applyCashBalanceSnapshot(
      userId,
      { accountId, balanceEur: 150.25, asOfDate: "2030-02-28" },
      APPLY_OPTS,
    );
    expect(advanced.previous).toMatchObject({
      balanceEur: 100,
      asOfDate: "2030-01-31",
    });
    const input = undoFor(userId, accountId, advanced);
    await undoCashBalanceSnapshot(userId, input, OPTS);
    expect(await read()).toMatchObject({
      quantity: 100,
      transactionDate: "2030-01-31",
    });
    await expect(
      undoCashBalanceSnapshot(userId, input, OPTS),
    ).rejects.toBeInstanceOf(CashSnapshotUndoChangedError);
    expect(await read()).toMatchObject({ quantity: 100 });
  });

  it("refuses when the balance changed since the import", async () => {
    const { userId, accountId, read } = await setup("undo-changed");
    await applyCashBalanceSnapshot(
      userId,
      { accountId, balanceEur: 100, asOfDate: "2030-01-31" },
      APPLY_OPTS,
    );
    const advanced = await applyCashBalanceSnapshot(
      userId,
      { accountId, balanceEur: 150.25, asOfDate: "2030-02-28" },
      APPLY_OPTS,
    );
    await applyCashBalanceSnapshot(
      userId,
      { accountId, balanceEur: 160, asOfDate: "2030-03-05" },
      APPLY_OPTS,
    );
    await expect(
      undoCashBalanceSnapshot(
        userId,
        undoFor(userId, accountId, advanced),
        OPTS,
      ),
    ).rejects.toBeInstanceOf(CashSnapshotUndoChangedError);
    expect(await read()).toMatchObject({
      quantity: 160,
      transactionDate: "2030-03-05",
    });
  });

  it("removes the first Stichtag the import created", async () => {
    const { userId, accountId, read } = await setup("undo-first");
    const created = await applyCashBalanceSnapshot(
      userId,
      { accountId, balanceEur: 42.5, asOfDate: "2030-02-28" },
      APPLY_OPTS,
    );
    expect(created.previous).toBeNull();
    await undoCashBalanceSnapshot(
      userId,
      undoFor(userId, accountId, created),
      OPTS,
    );
    expect(await read()).toBeNull();
  });

  it("S2-1: previous:null cannot delete a manual opening the import did not create", async () => {
    const { userId, accountId, read } = await setup("undo-manual");
    // A manual opening: the apply that wrote it had no prior but the captain
    // later replaced it, so the "created" claim no longer holds.
    await applyCashBalanceSnapshot(
      userId,
      { accountId, balanceEur: 80, asOfDate: "2030-01-31" },
      APPLY_OPTS,
    );
    const manual = await applyCashBalanceSnapshot(
      userId,
      { accountId, balanceEur: 90, asOfDate: "2030-02-28" },
      APPLY_OPTS,
    );
    expect(manual.previous).not.toBeNull();
    // Crafted: previous:null with expected = the current snapshot.
    const crafted = {
      accountId,
      expected: { balanceEur: 90, asOfDate: "2030-02-28" },
      previous: null,
    };
    // No token, a forged token, and the real token for another claim: refused.
    for (const token of [
      "x",
      "9999999999999.forged",
      undoFor(userId, accountId, manual).token,
    ]) {
      await expect(
        undoCashBalanceSnapshot(userId, { ...crafted, token }, OPTS),
      ).rejects.toBeInstanceOf(CashSnapshotUndoTokenError);
    }
    // A token signed under a different secret or user is refused too.
    const foreign = signCashSnapshotUndoToken("someone-else", crafted, SECRET);
    await expect(
      undoCashBalanceSnapshot(userId, { ...crafted, token: foreign }, OPTS),
    ).rejects.toBeInstanceOf(CashSnapshotUndoTokenError);
    expect(await read()).toMatchObject({ quantity: 90 });
  });

  it("S2-1: a crafted previous cannot write an invented amount or date", async () => {
    const { userId, accountId, read } = await setup("undo-crafted");
    await applyCashBalanceSnapshot(
      userId,
      { accountId, balanceEur: 100, asOfDate: "2030-01-31" },
      APPLY_OPTS,
    );
    const advanced = await applyCashBalanceSnapshot(
      userId,
      { accountId, balanceEur: 150.25, asOfDate: "2030-02-28" },
      APPLY_OPTS,
    );
    const real = undoFor(userId, accountId, advanced);
    await expect(
      undoCashBalanceSnapshot(
        userId,
        {
          ...real,
          previous: { balanceEur: 99999, asOfDate: "2030-02-01", notes: null },
        },
        OPTS,
      ),
    ).rejects.toBeInstanceOf(CashSnapshotUndoTokenError);
    expect(await read()).toMatchObject({ quantity: 150.25 });
  });

  it("S2-1: re-runs the apply guards, refusing a card account and a non-cash account", async () => {
    // Card account: even a correctly signed token cannot restore a positive
    // balance (cardAccountNotPositive). The state is built with a negative
    // card balance, which the apply path allows.
    const card = await setup("undo-card", "SYNTH Kreditkarte");
    const cardApplied = await applyCashBalanceSnapshot(
      card.userId,
      { accountId: card.accountId, balanceEur: -50, asOfDate: "2030-02-28" },
      APPLY_OPTS,
    );
    const cardClaims = {
      accountId: card.accountId,
      expected: { balanceEur: -50, asOfDate: cardApplied.asOfDate },
      previous: { balanceEur: 40, asOfDate: "2030-01-31", notes: null },
    };
    const cardErr = await undoCashBalanceSnapshot(
      card.userId,
      {
        ...cardClaims,
        token: signCashSnapshotUndoToken(card.userId, cardClaims, SECRET),
      },
      OPTS,
    ).catch((e: unknown) => e);
    expect(isCashSnapshotError(cardErr)).toBe(true);
    expect(cardErr).toMatchObject({ code: "cardAccountNotPositive" });
    expect(await card.read()).toMatchObject({ quantity: -50 });

    // Non-cash account: refused with cashAccountOnly, nothing deleted.
    const other = await setup("undo-noncash");
    const applied = await applyCashBalanceSnapshot(
      other.userId,
      { accountId: other.accountId, balanceEur: 25, asOfDate: "2030-02-28" },
      APPLY_OPTS,
    );
    await withUserDb(other.userId, (db) =>
      db
        .update(accounts)
        .set({ accountType: "btc_wallet" })
        .where(eq(accounts.id, other.accountId)),
    );
    const otherErr = await undoCashBalanceSnapshot(
      other.userId,
      undoFor(other.userId, other.accountId, applied),
      OPTS,
    ).catch((e: unknown) => e);
    expect(isCashSnapshotError(otherErr)).toBe(true);
    expect(otherErr).toMatchObject({ code: "cashAccountOnly" });
    expect(await other.read()).toMatchObject({ quantity: 25 });
  });
});
