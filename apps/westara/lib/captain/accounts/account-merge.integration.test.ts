import { appendFileSync } from "node:fs";

import { and, eq, inArray } from "drizzle-orm";
import { Client } from "pg";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}));

import { isDomainErrorCode } from "@/lib/api/domain-error-shared";
import {
  applyAccountMerge,
  undoAccountMerge,
} from "@/lib/captain/accounts/account-merge";
import { previewAccountMerge } from "@/lib/captain/accounts/account-merge-query";
import { accountMergeAdvisoryLockKey } from "@/lib/captain/accounts/account-merge-shared";
import {
  createBudgetTransaction,
  createBudgetTransactionsBulk,
} from "@/lib/captain/budget/budget-transactions";
import { withOwnerDb, withUserDb } from "@/lib/db";
import {
  accountMergeBatches,
  accounts,
  budgetEntries,
  budgetTransactions,
} from "@/lib/db/domain-schema";
import { householdMembers } from "@/lib/db/schema";
import { ensurePersonalHousehold } from "@/lib/entitlements/household";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const evidence = (...parts: unknown[]) => {
  const out = process.env.AM_EVIDENCE_FILE;
  const line = parts
    .map((p) => (typeof p === "string" ? p : JSON.stringify(p)))
    .join(" ");
  if (out) appendFileSync(out, `${line}\n`);
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function snapshot(userId: string) {
  return withOwnerDb(async (db) => {
    const tx = await db
      .select({
        id: budgetTransactions.id,
        accountId: budgetTransactions.accountId,
        date: budgetTransactions.date,
        payee: budgetTransactions.payee,
        amount: budgetTransactions.amount,
        flow: budgetTransactions.flow,
        category: budgetTransactions.category,
        notes: budgetTransactions.notes,
        importHash: budgetTransactions.importHash,
        transferPairId: budgetTransactions.transferPairId,
        splitParentId: budgetTransactions.splitParentId,
        splitRole: budgetTransactions.splitRole,
        contractId: budgetTransactions.contractId,
        statementId: budgetTransactions.statementId,
      })
      .from(budgetTransactions)
      .where(eq(budgetTransactions.userId, userId));
    tx.sort((a, b) => a.id.localeCompare(b.id));
    const entries = await db
      .select({
        year: budgetEntries.year,
        month: budgetEntries.month,
        category: budgetEntries.category,
        flow: budgetEntries.flow,
        actual: budgetEntries.actual,
      })
      .from(budgetEntries)
      .where(eq(budgetEntries.userId, userId));
    const rollup = entries
      .filter((e) => Number(e.actual) !== 0)
      .map(
        (e) =>
          `${e.year}-${e.month}|${e.category}|${e.flow}|${Number(e.actual).toFixed(2)}`,
      )
      .sort();
    const accts = await db
      .select({ id: accounts.id, isActive: accounts.isActive })
      .from(accounts)
      .where(eq(accounts.userId, userId));
    accts.sort((a, b) => a.id.localeCompare(b.id));
    return { tx, rollup, accts };
  });
}

describe.skipIf(!hasDb)("account merge on Postgres (scratch)", () => {
  const userIds: string[] = [];
  afterAll(async () => {
    for (const id of userIds) await deleteTestUser(id);
  });

  it("merge then undo restores rows, accounts and signed rollups; scoping; lock", async () => {
    const owner = await registerEphemeralCaptain("am-owner");
    const member = await registerEphemeralCaptain("am-member");
    const stranger = await registerEphemeralCaptain("am-stranger");
    userIds.push(owner.id, member.id, stranger.id);
    const household = await ensurePersonalHousehold(owner.id, "AM HH");
    await withOwnerDb(async (db) => {
      await db.insert(householdMembers).values({
        householdId: household.id,
        userId: member.id,
        role: "member",
      });
    });

    const keepId = await createBankCashAccount(
      owner.id,
      `am-keep-${Date.now()}`,
      { name: "Giro alt" },
    );
    await sleep(20);
    const dropId = await createBankCashAccount(
      owner.id,
      `am-drop-${Date.now()}`,
      { name: "Giro neu" },
    );

    const mk = (
      accountId: string,
      date: string,
      payee: string,
      amount: number,
      extra: Record<string, unknown> = {},
    ) =>
      createBudgetTransaction(owner.id, {
        date,
        payee,
        amount,
        flow: "expense",
        category: "Other",
        accountId,
        ...extra,
      });
    const k1 = await mk(keepId, "2026-09-01", "REWE Markt", 40.1, {
      notes: "mine",
    });
    const k2 = await mk(keepId, "2026-09-03", "Stadtwerke", 75);
    const k3 = await mk(keepId, "2026-09-05", "Baecker", 5.2);
    const d1 = await mk(dropId, "2026-09-01", "REWE Markt", 40.1);
    const d2 = await mk(dropId, "2026-09-04", "Stadtwerke", 75, {
      notes: "from drop",
    });
    const d3 = await mk(dropId, "2026-09-06", "Netflix", 12.99);
    const d4 = await mk(dropId, "2026-09-07", "Spotify", 9.99, {
      category: "Groceries",
    });
    const k5 = await mk(keepId, "2026-09-08", "Edeka", 20);
    const d5 = await mk(dropId, "2026-09-08", "Edeka", 20);

    const preview = await previewAccountMerge({
      actorUserId: owner.id,
      accountId: keepId,
      partnerAccountId: dropId,
    });
    evidence("PREVIEW", JSON.stringify(preview).slice(0, 2500));

    const before = await snapshot(owner.id);
    evidence("BEFORE rows", before.tx.length, "rollup", before.rollup);

    // Stranger cannot merge or preview someone else's accounts.
    await expect(
      applyAccountMerge({
        actorUserId: stranger.id,
        keepAccountId: keepId,
        dropAccountId: dropId,
        resolutions: { [d5.id]: "keep_both" },
      }),
    ).rejects.toBeTruthy();
    // Household member cannot merge the owner's accounts.
    const memberErr = await applyAccountMerge({
      actorUserId: member.id,
      keepAccountId: keepId,
      dropAccountId: dropId,
      resolutions: { [d5.id]: "keep_both" },
    }).then(
      () => null,
      (e: unknown) => e,
    );
    evidence(
      "MEMBER apply error",
      (memberErr as Error)?.name,
      (memberErr as { code?: string })?.code,
      (memberErr as Error)?.message,
    );
    expect(memberErr).toBeTruthy();
    expect(await snapshot(owner.id)).toEqual(before);

    // Unresolved ambiguous row refused.
    await expect(
      applyAccountMerge({
        actorUserId: owner.id,
        keepAccountId: keepId,
        dropAccountId: dropId,
      }),
    ).rejects.toSatisfy((e: unknown) =>
      isDomainErrorCode(e, "ACCOUNT_MERGE_AMBIGUOUS"),
    );
    expect(await snapshot(owner.id)).toEqual(before);

    // Lock: hold the same advisory xact lock on a raw connection; apply must wait.
    const raw = new Client({
      connectionString: process.env.DATABASE_URL_UNPOOLED,
    });
    await raw.connect();
    await raw.query("begin");
    await raw.query("select pg_advisory_xact_lock(hashtext($1))", [
      accountMergeAdvisoryLockKey(owner.id),
    ]);
    let settled = false;
    const applyP = applyAccountMerge({
      actorUserId: owner.id,
      keepAccountId: keepId,
      dropAccountId: dropId,
      resolutions: { [d5.id]: "keep_both" },
    }).finally(() => {
      settled = true;
    });
    const holenP = (async () => {
      await sleep(300);
      return createBudgetTransactionsBulk(owner.id, {
        transactions: [
          {
            date: "2026-09-09",
            payee: "Holen Test",
            amount: 3.33,
            flow: "expense",
            category: "Other",
            accountId: dropId,
            importHash: "banksapi:test-holen-1",
          },
        ],
      }).then(
        (r) => ({ ok: true as const, r }),
        (e: unknown) => ({ ok: false as const, e }),
      );
    })();
    await sleep(1500);
    const waiting = await raw.query(
      "select count(*)::int as n from pg_locks where locktype='advisory' and not granted",
    );
    evidence(
      "WAITING advisory lockers while held:",
      waiting.rows[0].n,
      "settled:",
      settled,
    );
    expect(settled).toBe(false);
    expect(waiting.rows[0].n).toBeGreaterThanOrEqual(1);
    await raw.query("commit");
    const applied = await applyP;
    const holen = await holenP;
    evidence("APPLIED", JSON.stringify(applied));
    evidence(
      "HOLEN after lock",
      holen.ok
        ? `ok created=${holen.r.created.length} acct=${holen.r.created[0]?.accountId}`
        : `err ${(holen.e as Error)?.message}`,
    );
    // remove the Holen row so the undo comparison is clean
    if (holen.ok) {
      await withOwnerDb((db) =>
        db.delete(budgetTransactions).where(
          inArray(
            budgetTransactions.id,
            holen.r.created.map((c) => c.id),
          ),
        ),
      );
    }

    const mid = await snapshot(owner.id);
    evidence(
      "AFTER MERGE rows",
      mid.tx.length,
      "rollup",
      mid.rollup,
      "accts",
      JSON.stringify(mid.accts),
    );
    const byId = new Map(mid.tx.map((r) => [r.id, r]));
    expect(byId.has(k1.id)).toBe(true);
    expect(byId.has(d1.id)).toBe(false);
    expect(byId.get(d2.id)?.accountId).toBe(keepId);
    expect(byId.has(k2.id)).toBe(false);
    expect(byId.get(d3.id)?.accountId).toBe(keepId);
    expect(byId.get(d4.id)?.accountId).toBe(keepId);
    expect(byId.get(k3.id)?.accountId).toBe(keepId);
    expect(byId.get(k5.id)?.accountId).toBe(keepId);
    expect(byId.get(d5.id)?.accountId).toBe(keepId);
    expect(mid.tx.filter((r) => r.accountId === dropId)).toHaveLength(0);
    expect(mid.accts.find((a) => a.id === dropId)?.isActive).toBe(false);

    // Second concurrent apply on the same pair after the first: refused.
    const again = await applyAccountMerge({
      actorUserId: owner.id,
      keepAccountId: keepId,
      dropAccountId: dropId,
      resolutions: { [d5.id]: "keep_both" },
    }).then(
      () => null,
      (e: unknown) => e,
    );
    evidence(
      "SECOND APPLY",
      (again as { code?: string })?.code ?? (again as Error)?.message ?? again,
    );
    expect(again).toSatisfy((e: unknown) =>
      isDomainErrorCode(e, "ACCOUNT_MERGE_NOT_FOUND"),
    );

    // Two truly parallel applies on a fresh pair: exactly one wins.
    const a2 = await createBankCashAccount(owner.id, `am-a2-${Date.now()}`, {
      name: "Spar alt",
    });
    await sleep(20);
    const b2 = await createBankCashAccount(owner.id, `am-b2-${Date.now()}`, {
      name: "Spar neu",
    });
    await mk(a2, "2026-08-01", "Zins", 1.11, { notes: "x" });
    await mk(b2, "2026-08-01", "Zins", 1.11);
    await mk(b2, "2026-08-02", "Gebuehr", 2.22);
    const par = await Promise.allSettled([
      applyAccountMerge({
        actorUserId: owner.id,
        keepAccountId: a2,
        dropAccountId: b2,
      }),
      applyAccountMerge({
        actorUserId: owner.id,
        keepAccountId: a2,
        dropAccountId: b2,
      }),
    ]);
    evidence(
      "PARALLEL",
      par.map((p) =>
        p.status === "fulfilled"
          ? "ok"
          : `rejected ${(p.reason as { code?: string })?.code ?? (p.reason as Error)?.message}`,
      ),
    );
    const parBatches = await withOwnerDb((db) =>
      db
        .select({ id: accountMergeBatches.id })
        .from(accountMergeBatches)
        .where(
          and(
            eq(accountMergeBatches.userId, owner.id),
            eq(accountMergeBatches.keepAccountId, a2),
          ),
        ),
    );
    expect(par.filter((p) => p.status === "fulfilled")).toHaveLength(1);
    expect(parBatches).toHaveLength(1);

    // RLS: member and stranger see no batches; cannot undo.
    const memberSees = await withUserDb(member.id, (db) =>
      db.select({ id: accountMergeBatches.id }).from(accountMergeBatches),
    );
    const strangerSees = await withUserDb(stranger.id, (db) =>
      db.select({ id: accountMergeBatches.id }).from(accountMergeBatches),
    );
    const ownerSees = await withUserDb(owner.id, (db) =>
      db.select({ id: accountMergeBatches.id }).from(accountMergeBatches),
    );
    evidence(
      "RLS batches owner/member/stranger",
      ownerSees.length,
      memberSees.length,
      strangerSees.length,
    );
    expect(memberSees).toHaveLength(0);
    expect(strangerSees).toHaveLength(0);
    expect(ownerSees.length).toBeGreaterThanOrEqual(2);
    const memberUndo = await undoAccountMerge({
      actorUserId: member.id,
      batchId: applied.batchId,
    }).then(
      () => null,
      (e: unknown) => e,
    );
    const strangerUndo = await undoAccountMerge({
      actorUserId: stranger.id,
      batchId: applied.batchId,
    }).then(
      () => null,
      (e: unknown) => e,
    );
    evidence(
      "UNDO member/stranger",
      (memberUndo as { code?: string })?.code ?? (memberUndo as Error)?.message,
      (strangerUndo as { code?: string })?.code ??
        (strangerUndo as Error)?.message,
    );
    expect(memberUndo).toBeTruthy();
    expect(strangerUndo).toBeTruthy();
    // a raw RLS write as member must not touch the owner's batch
    const memberUpd = await withUserDb(member.id, (db) =>
      db
        .update(accountMergeBatches)
        .set({ restoredAt: new Date() })
        .where(eq(accountMergeBatches.id, applied.batchId))
        .returning({ id: accountMergeBatches.id }),
    );
    expect(memberUpd).toHaveLength(0);

    // Undo by owner restores everything for the first pair.
    const undone = await undoAccountMerge({
      actorUserId: owner.id,
      batchId: applied.batchId,
    });
    evidence("UNDONE", JSON.stringify(undone));
    const after = await snapshot(owner.id);
    const afterFirstPair = {
      ...after,
      tx: after.tx.filter(
        (r) =>
          before.tx.some((b) => b.id === r.id) ||
          (r.accountId !== a2 && r.accountId !== b2),
      ),
    };
    const accFilter = (s: typeof before) =>
      s.accts.filter((a) => a.id === keepId || a.id === dropId);
    const diffs = before.tx.filter(
      (b) =>
        JSON.stringify(b) !==
        JSON.stringify(after.tx.find((r) => r.id === b.id)),
    );
    evidence(
      "UNDO row diffs",
      JSON.stringify(diffs),
      JSON.stringify(diffs.map((d) => after.tx.find((r) => r.id === d.id))),
    );
    expect(
      afterFirstPair.tx.filter(
        (r) => r.accountId === keepId || r.accountId === dropId,
      ),
    ).toEqual(before.tx);
    expect(accFilter(after)).toEqual(accFilter(before));
    const rollupFirst = (rs: string[]) =>
      rs.filter((r) => r.startsWith("2026-9|"));
    evidence(
      "ROLLUP before/after",
      rollupFirst(before.rollup),
      rollupFirst(after.rollup),
    );
    expect(rollupFirst(after.rollup)).toEqual(rollupFirst(before.rollup));
    await expect(
      undoAccountMerge({ actorUserId: owner.id, batchId: applied.batchId }),
    ).rejects.toSatisfy((e: unknown) =>
      isDomainErrorCode(e, "ACCOUNT_MERGE_ALREADY_RESTORED"),
    );
  }, 120_000);
});
