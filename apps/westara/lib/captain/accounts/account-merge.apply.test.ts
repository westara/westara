import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

function read(rel: string): string {
  return readFileSync(path.join(import.meta.dirname, rel), "utf8");
}

describe("account merge apply contracts", () => {
  const apply = read("account-merge.ts");
  const write = read("account-merge-write.ts");
  const bulk = read("../budget/budget-transactions.ts");
  const bulkCreate = read("../budget/budget-transactions-bulk.ts");
  const cron = read("../../../app/api/bank-ais/cron-disconnect/route.ts");

  it("locks merge and Holen booking writes with the same helper", () => {
    expect(apply).toContain("lockAccountMergeTx");
    expect(apply).toContain("withHouseholdLedgerWrite");
    expect(bulk).toContain("lockAccountMergeTx");
    expect(bulkCreate).toContain("lockAccountMergeTx");
    const lock = read("account-merge-lock.ts");
    expect(lock).toContain("pg_advisory_xact_lock");
    expect(lock).toContain("accountMergeAdvisoryLockKey");
  });

  it("undoes newest first and only moves rows still on the kept account", () => {
    const start = apply.indexOf("export async function undoAccountMerge");
    const body = apply.slice(start, apply.indexOf("\nexport ", start + 1));
    const orderAt = body.indexOf("ACCOUNT_MERGE_UNDO_ORDER");
    expect(orderAt).toBeGreaterThan(-1);
    expect(orderAt).toBeLessThan(body.indexOf("asDropped("));
    expect(
      body.match(
        /eq\((budgetTransactions|transactions|holdings)\.accountId, keepAccountId\)/g,
      )?.length,
    ).toBeGreaterThanOrEqual(5);
  });

  it("sends writes for a merged-away account to the account that stayed", () => {
    for (const [src, name] of [
      [bulkCreate, "export async function createBudgetTransactionsBulk"],
      [bulk, "export async function createBudgetTransactionInDb"],
    ] as const) {
      const start = src.indexOf(name);
      const end = src.indexOf("\nexport ", start + 1);
      const body = src.slice(start, end === -1 ? undefined : end);
      const lockAt = body.indexOf("lockAccountMergeTx");
      const redirectAt = body.indexOf("resolveMergedAccountTargets");
      expect(lockAt).toBeGreaterThan(-1);
      expect(redirectAt).toBeGreaterThan(lockAt);
    }
    const redirect = read("account-merge-redirect.ts");
    expect(redirect).toContain("isNull(accountMergeBatches.restoredAt)");
    expect(redirect).toContain("isNull(accountMergeBatches.purgedAt)");
  });

  it("re-points receipt matches before deleting the losing booking", () => {
    const body = write.slice(
      write.indexOf("export async function applyPlanInTx"),
    );
    const receiptAt = body.indexOf("update(budgetReceiptMatches)");
    const deleteAt = body.indexOf("delete(budgetTransactions)");
    expect(receiptAt).toBeGreaterThan(-1);
    expect(deleteAt).toBeGreaterThan(receiptAt);
  });

  it("records a staff audit of ids and counts only", () => {
    expect(apply).toContain('action: "data.account.merge"');
    expect(apply).toContain("actorUserId: input.actorUserId");
    expect(apply).not.toMatch(/metadata:\s*\{[^}]*payee/);
    expect(apply).not.toMatch(/metadata:\s*\{[^}]*iban/i);
  });

  it("locks and filters the ledger write user", () => {
    expect(
      apply.match(/const ledgerUserId = assertLedgerWriteUserId\(scope\)/g),
    ).toHaveLength(2);
    expect(apply).toContain("lockAccountMergeTx(db, ledgerUserId)");
    expect(apply).not.toContain("lockAccountMergeTx(db, input.actorUserId)");
    expect(apply).not.toContain("eq(accounts.userId, input.actorUserId)");
    expect(apply).toContain("revalidateFleetBridgeCachesForActorAndOwner");
    expect(apply).toContain("dataUserId: ledgerUserId");
  });

  it("purges expired batches from the existing disconnect cron", () => {
    expect(cron).toContain("purgeExpiredAccountMergeBatches");
    expect(apply).toContain(
      "export async function purgeExpiredAccountMergeBatches",
    );
  });

  it("purges under the merge lock and only while undo has not restored", () => {
    const start = apply.indexOf(
      "export async function purgeExpiredAccountMergeBatches",
    );
    const body = apply.slice(start);
    const lockAt = body.indexOf("lockAccountMergeTx");
    const deleteAt = body.indexOf("delete(accounts)");
    expect(body).toContain("db.transaction");
    expect(lockAt).toBeGreaterThan(-1);
    expect(deleteAt).toBeGreaterThan(lockAt);
    expect(body).toContain("isNull(accountMergeBatches.restoredAt)");
    const claimAt = body.indexOf("isNull(accountMergeBatches.restoredAt)");
    expect(claimAt).toBeLessThan(deleteAt);
    expect(body).not.toContain(".where(eq(accountMergeBatches.id, batch.id))");
  });
});

describe("account merge booking reveal and rollup", () => {
  const model = read("account-merge-model.ts");
  const write = read("account-merge-write.ts");
  const apply = read("account-merge.ts");

  it("reveals planner text and leaves the sealed rows for undo", () => {
    const start = model.indexOf("export async function loadMergeContext");
    const body = model.slice(
      start,
      model.indexOf("\nexport function bucketsFor"),
    );
    const storedAt = body.indexOf(
      "const stored = bookingRows.map(storeBooking)",
    );
    const revealAt = body.indexOf("revealBudgetTransactionRows");
    const bookingsAt = body.indexOf("revealedBookings.map");
    expect(storedAt).toBeGreaterThan(-1);
    expect(revealAt).toBeGreaterThan(storedAt);
    expect(bookingsAt).toBeGreaterThan(revealAt);
    expect(body).toContain("stored.map((row) => ({ ...row }))");
    expect(apply).not.toContain("revealBudgetTransactionRows");
    const undo = apply.slice(
      apply.indexOf("export async function undoAccountMerge"),
    );
    expect(undo).not.toContain("revealBudgetTransactionRows");
  });

  it("persists sealed loser notes when a pair carries notes", () => {
    const body = write.slice(
      write.indexOf("export async function applyPlanInTx"),
    );
    expect(body).toContain("pair.carry.notes ? loser.notes : survivor.notes");
  });

  it("rolls up the category copied onto the survivor", () => {
    const body = write.slice(
      write.indexOf("export async function applyPlanInTx"),
    );
    const bucketsAt = body.indexOf("const buckets = bucketsFor");
    expect(bucketsAt).toBeGreaterThan(-1);
    expect(body.slice(bucketsAt)).toContain("pair.carry.category");
  });

  it("snapshots EUR openings before the legacy move", () => {
    const body = write.slice(
      write.indexOf("export async function applyPlanInTx"),
      write.indexOf("async function shiftLegacy"),
    );
    const snapAt = body.indexOf("loadEurOpening");
    const shiftAt = body.indexOf("shiftLegacy(");
    expect(snapAt).toBeGreaterThan(-1);
    expect(snapAt).toBeLessThan(shiftAt);
    const opening = write.slice(
      write.indexOf("async function preferLiveOpening"),
    );
    expect(opening).toContain("stageMissingKeepEurOpening");
    expect(opening).toContain("deleteMovedId");
    expect(opening).not.toContain("beforeRows.find");
    expect(opening).toContain("before: staged.openingBefore");
  });
});
