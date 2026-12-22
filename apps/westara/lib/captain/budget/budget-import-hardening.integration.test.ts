/**
 * S2-13 (+ #359 follow-ups S2-10, S2-11): real persist (`createBudgetTransactionsBulk`) and the real cash
 * snapshot write for the import-hardening rules. Self-skips without
 * DATABASE_URL; CI's db pass runs it. Synthetic data only (2023, SYNTH, REF).
 */
import { and, asc, eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

// Next cache tags need a request context; the write itself is under test.
vi.mock("@/lib/captain/fleet/invalidate-fleet-caches", () => ({
  revalidateFleetBridgeCachesForActorAndOwner: vi.fn(async () => {}),
}));

import { applyAccountMerge } from "@/lib/captain/accounts/account-merge";
import {
  fixtureF6,
  fixtureF7aNew,
  fixtureF7Legacy,
  synthLine,
} from "@/lib/captain/ai/__fixtures__/import-hardening/gen-import-fixtures";
import {
  analyzeBankCsvDupImpact,
  type BankCsvDupImpactRow,
  markBankCsvImportRows,
} from "@/lib/captain/ai/bank-csv-periods-shared";
import {
  bankCsvImportHashAliases,
  bankCsvImportKeyCandidates,
  rewriteBankCsvRefKeyAccount,
} from "@/lib/captain/ai/bank-csv-types-shared";
import { moveBudgetTransactionsToAccount } from "@/lib/captain/budget/budget-duplicate-actions";
import { createAccountStatement } from "@/lib/captain/budget/budget-statements";
import {
  createBudgetTransaction,
  createBudgetTransactionsBulk,
  getBudgetTransactions,
} from "@/lib/captain/budget/budget-transactions";
import { acceptBudgetReconcilePairs } from "@/lib/captain/budget/budget-transactions-reconcile";
import { applyCashBalanceSnapshot } from "@/lib/captain/import/cash-snapshot";
import { withUserDb } from "@/lib/db";
import {
  accounts,
  budgetTransactions,
  holdings,
  transactions,
} from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const DATE = "2023-08-18";
const AMOUNT = 4.38;

const pad = (n: number) => String(n).padStart(6, "0");

/** One CAMT servicer file line → bulk input (new `ref:servicer:` form). */
function line(accountId: string, n: number, form: "new" | "legacy" = "new") {
  const keys = bankCsvImportKeyCandidates({
    date: DATE,
    amount: AMOUNT,
    description: `SYNTH-${pad(n).slice(3)} Lastschrift`,
    flow: "expense",
    ref: `REF${pad(n)}`,
    refSource: "servicer",
    accountKeyScope: accountId,
  });
  const importHash =
    form === "legacy"
      ? (bankCsvImportHashAliases(keys.primary)[0] ?? keys.primary)
      : keys.primary;
  return {
    date: DATE,
    payee: `SYNTH-${pad(n).slice(3)} Lastschrift`,
    amount: AMOUNT,
    flow: "expense" as const,
    category: "Groceries",
    accountId,
    importHash,
    legacyImportHash: keys.legacyClaim,
  };
}

function range(from: number, to: number): number[] {
  const out: number[] = [];
  for (let n = from; n <= to; n++) out.push(n);
  return out;
}

/** A fixture file line → bulk input in the chosen stored form. */
function fixtureLine(
  row: BankCsvDupImpactRow,
  accountId: string,
  form: "new" | "legacy" = "new",
) {
  const keys = bankCsvImportKeyCandidates({
    date: row.date,
    amount: row.amount,
    description: row.hashDescription || row.description,
    flow: row.flow,
    ref: row.ref,
    refSource: row.refSource,
    occurrence: row.occurrence,
    accountKeyScope: accountId,
  });
  const importHash =
    form === "legacy"
      ? (bankCsvImportHashAliases(keys.primary)[0] ?? keys.primary)
      : keys.primary;
  return {
    date: row.date,
    payee: row.description,
    amount: row.amount,
    flow: row.flow,
    category: "Groceries",
    accountId,
    importHash,
    legacyImportHash: keys.legacyClaim,
  };
}

function accountRows(userId: string, accountId: string) {
  return withUserDb(userId, (db) =>
    db
      .select({
        id: budgetTransactions.id,
        amount: budgetTransactions.amount,
        importHash: budgetTransactions.importHash,
        cleared: budgetTransactions.cleared,
      })
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, userId),
          eq(budgetTransactions.accountId, accountId),
        ),
      ),
  );
}

function centsSum(rows: readonly { amount: string | number }[]): number {
  return rows.reduce(
    (sum, row) => sum + Math.round(Number(row.amount) * 100),
    0,
  );
}

describe.skipIf(!hasDb)("import hardening persist (S2-13)", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  async function setup(label: string) {
    const captain = await registerEphemeralCaptain(label);
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `vitest-${label}-${Date.now()}`,
    );
    return { userId: captain.id, accountId };
  }

  it("hidden twin is not a slot, a manual keep is", async () => {
    const { userId, accountId } = await setup("ih-twin");
    // Cleared hashed twin (hidden) on the key.
    await createBudgetTransaction(userId, {
      date: DATE,
      payee: "SYNTH twin",
      amount: AMOUNT,
      flow: "expense",
      category: "Groceries",
      accountId,
      importHash: `bankcsv:${DATE}|-${AMOUNT}|synth twin`,
      cleared: true,
    });
    // Visible manual keep on the key.
    await createBudgetTransaction(userId, {
      date: DATE,
      payee: "SYNTH manual",
      amount: AMOUNT,
      flow: "expense",
      category: "Groceries",
      accountId,
    });
    const bulk = await createBudgetTransactionsBulk(userId, {
      transactions: [line(accountId, 1), line(accountId, 2)],
    });
    expect(bulk.failed).toBe(0);
    expect(bulk.created).toHaveLength(1);
    expect(bulk.skipped).toBe(1);
  }, 60_000);

  // S2-10: Holen content-hash lines (a vendor without a transaction id) skip
  // against a visible manual row on the same account, day and signed amount.
  // 1:1 by count, no payee check (the accepted S2-9 trade-off, applied to sync).
  function holenContentLine(accountId: string, name: string) {
    return {
      date: DATE,
      payee: name,
      amount: AMOUNT,
      flow: "expense" as const,
      category: "Groceries",
      accountId,
      importHash: `bankais:content:${DATE}|-${AMOUNT}|${name.toLowerCase()}`,
    };
  }

  it("S2-10: a Holen content-hash line is created when no visible row stands on the key (control)", async () => {
    const { userId, accountId } = await setup("ih-s210-ctl");
    const bulk = await createBudgetTransactionsBulk(userId, {
      transactions: [holenContentLine(accountId, "SYNTH Holen A")],
    });
    expect(bulk.failed).toBe(0);
    expect(bulk.created).toHaveLength(1);
    expect(bulk.skipped).toBe(0);
  }, 60_000);

  it("S2-10: a Holen content-hash line is skipped against a visible manual row (no payee check)", async () => {
    const { userId, accountId } = await setup("ih-s210-manual");
    await createBudgetTransaction(userId, {
      date: DATE,
      payee: "SYNTH manual entry",
      amount: AMOUNT,
      flow: "expense",
      category: "Groceries",
      accountId,
    });
    const bulk = await createBudgetTransactionsBulk(userId, {
      transactions: [holenContentLine(accountId, "SYNTH Holen B")],
    });
    expect(bulk.failed).toBe(0);
    expect(bulk.created).toHaveLength(0);
    expect(bulk.skipped).toBe(1);
  }, 60_000);

  it("S2-10: 1:1 by count — one manual row absorbs one of two content-hash lines", async () => {
    const { userId, accountId } = await setup("ih-s210-count");
    await createBudgetTransaction(userId, {
      date: DATE,
      payee: "SYNTH manual entry",
      amount: AMOUNT,
      flow: "expense",
      category: "Groceries",
      accountId,
    });
    const bulk = await createBudgetTransactionsBulk(userId, {
      transactions: [
        holenContentLine(accountId, "SYNTH Holen C"),
        holenContentLine(accountId, "SYNTH Holen D"),
      ],
    });
    expect(bulk.failed).toBe(0);
    expect(bulk.created).toHaveLength(1);
    expect(bulk.skipped).toBe(1);
  }, 60_000);

  it("58 key lines with 3 manual keeps → 55 created", async () => {
    const { userId, accountId } = await setup("ih-58");
    for (const n of [1, 2, 3]) {
      await createBudgetTransaction(userId, {
        date: DATE,
        payee: `SYNTH manual ${n}`,
        amount: AMOUNT,
        flow: "expense",
        category: "Groceries",
        accountId,
      });
    }
    const bulk = await createBudgetTransactionsBulk(userId, {
      transactions: range(1, 58).map((n) => line(accountId, n)),
    });
    expect(bulk.failed).toBe(0);
    expect(bulk.created).toHaveLength(55);
    expect(bulk.skipped).toBe(3);
  }, 60_000);

  it("45 stored new-form servicer + 15 new servicer refs → 15 created (H2)", async () => {
    const { userId, accountId } = await setup("ih-45new");
    const seed = await createBudgetTransactionsBulk(userId, {
      transactions: range(1, 45).map((n) => line(accountId, n)),
    });
    expect(seed.created).toHaveLength(45);
    const bulk = await createBudgetTransactionsBulk(userId, {
      transactions: range(101, 115).map((n) => line(accountId, n)),
    });
    expect(bulk.failed).toBe(0);
    expect(bulk.created).toHaveLength(15);
    expect(bulk.skipped).toBe(0);
  }, 60_000);

  it("pin: 45 stored legacy plain-ref + 15 new servicer refs, no re-upload → 0 created (decision b, F7-legacy 45/105)", async () => {
    const { userId, accountId } = await setup("ih-45leg");
    const seed = await createBudgetTransactionsBulk(userId, {
      transactions: range(1, 45).map((n) => line(accountId, n, "legacy")),
    });
    expect(seed.created).toHaveLength(45);
    const bulk = await createBudgetTransactionsBulk(userId, {
      transactions: range(101, 115).map((n) => line(accountId, n)),
    });
    expect(bulk.failed).toBe(0);
    expect(bulk.created).toHaveLength(0);
    expect(bulk.skipped).toBe(15);
  }, 60_000);

  it("45 plain-ref rows on a camt statement + 15 servicer lines → 15 created, rerun 0", async () => {
    const { userId, accountId } = await setup("ih-45camt");
    const statement = await createAccountStatement(userId, {
      accountId,
      source: "camt",
      integrityStatus: "balanced",
      periodEnd: "2023-08-31",
      currency: "EUR",
      txCount: 45,
      fileLabel: "SYNTH CAMT",
    });
    const seed = await createBudgetTransactionsBulk(userId, {
      transactions: range(1, 45).map((n) => ({
        ...line(accountId, n, "legacy"),
        statementId: statement.id,
      })),
    });
    expect(seed.created).toHaveLength(45);
    const incoming = range(101, 115).map((n) => line(accountId, n));
    const bulk = await createBudgetTransactionsBulk(userId, {
      transactions: incoming,
    });
    expect(bulk.failed).toBe(0);
    expect(bulk.created).toHaveLength(15);
    expect(bulk.skipped).toBe(0);
    const again = await createBudgetTransactionsBulk(userId, {
      transactions: incoming,
    });
    expect(again.failed).toBe(0);
    expect(again.created).toHaveLength(0);
    expect(again.skipped).toBe(15);
  }, 60_000);

  it("pin: 45 plain-ref rows on a csv statement + 15 servicer lines → 0 created", async () => {
    const { userId, accountId } = await setup("ih-45csv");
    const statement = await createAccountStatement(userId, {
      accountId,
      source: "csv",
      integrityStatus: "balanced",
      periodEnd: "2023-08-31",
      currency: "EUR",
      txCount: 45,
      fileLabel: "SYNTH CSV",
    });
    const seed = await createBudgetTransactionsBulk(userId, {
      transactions: range(1, 45).map((n) => ({
        ...line(accountId, n, "legacy"),
        statementId: statement.id,
      })),
    });
    expect(seed.created).toHaveLength(45);
    const bulk = await createBudgetTransactionsBulk(userId, {
      transactions: range(101, 115).map((n) => line(accountId, n)),
    });
    expect(bulk.failed).toBe(0);
    expect(bulk.created).toHaveLength(0);
    expect(bulk.skipped).toBe(15);
  }, 60_000);

  it("old-form re-upload → 0 created, stored hashes upgraded to ref:servicer: (decision a + S2-3)", async () => {
    const { userId, accountId } = await setup("ih-reup");
    const seed = await createBudgetTransactionsBulk(userId, {
      transactions: range(1, 3).map((n) => line(accountId, n, "legacy")),
    });
    expect(seed.created).toHaveLength(3);
    const again = await createBudgetTransactionsBulk(userId, {
      transactions: range(1, 3).map((n) => line(accountId, n)),
    });
    expect(again.created).toHaveLength(0);
    expect(again.skipped).toBe(3);
    const upgraded = await accountRows(userId, accountId);
    expect(upgraded.map((row) => row.importHash).sort()).toEqual(
      range(1, 3)
        .map((n) => line(accountId, n).importHash)
        .sort(),
    );
    const replace = await createBudgetTransactionsBulk(userId, {
      transactions: range(1, 3).map((n) => line(accountId, n)),
      replaceFileImport: true,
    });
    expect(replace.created).toHaveLength(0);
    expect(replace.replaced).toBe(0);
    await expect(
      createBudgetTransaction(userId, {
        ...line(accountId, 1),
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_IMPORT" });
  }, 60_000);

  it("stale cash snapshot → 409 code, opening row + holdings + notes unchanged; force writes", async () => {
    const { userId, accountId } = await setup("ih-cash");
    const opts = {
      locale: "de" as const,
      personFilter: { kind: "me" as const },
    };
    await applyCashBalanceSnapshot(
      userId,
      { accountId, balanceEur: 20, asOfDate: "2023-09-01" },
      opts,
    );
    const readState = () =>
      withUserDb(userId, async (db) => {
        const openings = await db
          .select({
            quantity: transactions.quantity,
            transactionDate: transactions.transactionDate,
            notes: transactions.notes,
          })
          .from(transactions)
          .where(
            and(
              eq(transactions.userId, userId),
              eq(transactions.accountId, accountId),
              eq(transactions.transactionType, "opening_balance"),
            ),
          );
        const held = await db
          .select({ quantity: holdings.quantity })
          .from(holdings)
          .where(eq(holdings.userId, userId));
        return { openings, held };
      });
    const before = await readState();
    expect(before.openings).toHaveLength(1);

    await expect(
      applyCashBalanceSnapshot(
        userId,
        { accountId, balanceEur: 16.85, asOfDate: "2023-08-01" },
        opts,
      ),
    ).rejects.toMatchObject({ code: "staleAsOf" });
    expect(await readState()).toEqual(before);

    await applyCashBalanceSnapshot(
      userId,
      { accountId, balanceEur: 16.85, asOfDate: "2023-08-01", force: true },
      opts,
    );
    const after = await readState();
    expect(after.openings).toHaveLength(1);
    expect(Number(after.openings[0]?.quantity)).toBe(16.85);
    expect(String(after.openings[0]?.transactionDate).slice(0, 10)).toBe(
      "2023-08-01",
    );
    expect(after.openings[0]?.notes).toContain(
      "vorher 20,00\u00a0€ @ 01.09.2023",
    );
  }, 60_000);

  // S1-1: Replace never skips a line against a row the same save deletes.
  const camtLines = (accountId: string) =>
    range(1, 3).map((n) => fixtureLine(synthLine(n), accountId));
  const reflessLines = (accountId: string) =>
    range(1, 3).map((n) =>
      fixtureLine(synthLine(n, { refless: true }), accountId),
    );
  const grokLines = (accountId: string) =>
    range(1, 3).map((n) =>
      fixtureLine(
        { ...synthLine(n, { refless: true }), ref: `REF${900000 + n}` },
        accountId,
      ),
    );

  for (const [label, csvLines] of [
    ["refless CSV", reflessLines],
    ["Grok plain refs", grokLines],
  ] as const) {
    it(`S1-1 red-before: CAMT stored + Replace with ${label} of the same month → lines created, CAMT replaced, count and sum unchanged`, async () => {
      const { userId, accountId } = await setup("ih-s11-rep");
      const seed = await createBudgetTransactionsBulk(userId, {
        transactions: camtLines(accountId),
      });
      expect(seed.created).toHaveLength(3);
      const before = await accountRows(userId, accountId);

      const replace = await createBudgetTransactionsBulk(userId, {
        transactions: csvLines(accountId),
        replaceFileImport: true,
      });
      expect(replace.failed).toBe(0);
      expect(replace.created).toHaveLength(3);
      expect(replace.skipped).toBe(0);
      expect(replace.replaced).toBe(3);

      const after = await accountRows(userId, accountId);
      expect(after).toHaveLength(before.length);
      expect(centsSum(after)).toBe(centsSum(before));
      expect(after.map((row) => row.importHash).sort()).toEqual(
        csvLines(accountId)
          .map((tx) => tx.importHash)
          .sort(),
      );
    }, 60_000);
  }

  it("pin S1-1: Add mode with a refless CSV over stored CAMT rows still skips (no change)", async () => {
    const { userId, accountId } = await setup("ih-s11-add");
    await createBudgetTransactionsBulk(userId, {
      transactions: camtLines(accountId),
    });
    const before = await accountRows(userId, accountId);
    const add = await createBudgetTransactionsBulk(userId, {
      transactions: reflessLines(accountId),
    });
    expect(add.created).toHaveLength(0);
    expect(add.skipped).toBe(3);
    expect(add.replaced).toBe(0);
    const after = await accountRows(userId, accountId);
    expect(after.map((row) => row.id).sort()).toEqual(
      before.map((row) => row.id).sort(),
    );
  }, 60_000);

  // S2-2: refusal checks look up both hash forms.
  async function twoAccounts(label: string) {
    const { userId, accountId } = await setup(label);
    const otherId = await createBankCashAccount(
      userId,
      `vitest-${label}-b-${Date.now()}`,
    );
    return { userId, a: accountId, b: otherId };
  }

  const servicerHash = (accountId: string) => line(accountId, 7).importHash;
  const plainHash = (accountId: string) =>
    line(accountId, 7, "legacy").importHash;

  it("S2-2 red-before: move old-form row onto an account holding its new-form twin → IMPORT_HASH_CONFLICT 409", async () => {
    const { userId, a, b } = await twoAccounts("ih-mv-old");
    const old = await createBudgetTransaction(userId, {
      ...line(a, 7, "legacy"),
    });
    await createBudgetTransaction(userId, { ...line(b, 7) });
    await expect(
      moveBudgetTransactionsToAccount(userId, [old.id], b),
    ).rejects.toMatchObject({ code: "IMPORT_HASH_CONFLICT", httpStatus: 409 });
    const stillOnA = await accountRows(userId, a);
    expect(stillOnA.map((row) => row.importHash)).toEqual([plainHash(a)]);
  }, 60_000);

  it("S2-2: move new-form row onto an account holding its old-form twin → refused", async () => {
    const { userId, a, b } = await twoAccounts("ih-mv-new");
    const fresh = await createBudgetTransaction(userId, { ...line(a, 7) });
    await createBudgetTransaction(userId, { ...line(b, 7, "legacy") });
    await expect(
      moveBudgetTransactionsToAccount(userId, [fresh.id], b),
    ).rejects.toMatchObject({ code: "IMPORT_HASH_CONFLICT", httpStatus: 409 });
    const stillOnA = await accountRows(userId, a);
    expect(stillOnA.map((row) => row.importHash)).toEqual([servicerHash(a)]);
  }, 60_000);

  it("S2-2 red-before: single create of a plain ref: hash when the servicer twin exists → DUPLICATE_IMPORT", async () => {
    const { userId, accountId } = await setup("ih-create-plain");
    await createBudgetTransaction(userId, { ...line(accountId, 7) });
    await expect(
      createBudgetTransaction(userId, { ...line(accountId, 7, "legacy") }),
    ).rejects.toMatchObject({ code: "DUPLICATE_IMPORT" });
    expect(await accountRows(userId, accountId)).toHaveLength(1);
  }, 60_000);

  // S2-3: an alias hit upgrades the stored row, so file 7 recovers its
  // 15 distinct-ref key lines after file 6 is uploaded once more.
  for (const earlier of ["camt", "manual"] as const) {
    // F7b link: the F6 saves link the 2 manual rows to F6 lines 1–2, so F7
    // recovers its 15 key lines here too (was 58 before linked_import_hash).
    const want = [66, 0, 60, 0];
    it(`S2-3 red-before: legacy ledger (earlier key rows ${earlier}) F6 → F6 again → F7 → F7 again = ${want.join(", ")}`, async () => {
      const { userId, accountId } = await setup(`ih-seq-${earlier}`);
      const f6 = fixtureF6().rows;
      const f7 = fixtureF7aNew().rows;
      // Ledger before F6: 82 unique lines + 2 earlier rows on the key.
      const seedRows = f6.slice(45 + 23);
      if (earlier === "camt") seedRows.push(...f6.slice(0, 2));
      const seed = await createBudgetTransactionsBulk(userId, {
        transactions: seedRows.map((row) =>
          fixtureLine(row, accountId, "legacy"),
        ),
      });
      expect(seed.created).toHaveLength(seedRows.length);
      if (earlier === "manual") {
        for (const row of f6.slice(0, 2)) {
          await createBudgetTransaction(userId, {
            date: row.date,
            payee: `${row.description} manual`,
            amount: row.amount,
            flow: row.flow,
            category: "Groceries",
            accountId,
          });
        }
      }
      const save = (rows: BankCsvDupImpactRow[], form: "new" | "legacy") =>
        createBudgetTransactionsBulk(userId, {
          transactions: rows.map((row) => fixtureLine(row, accountId, form)),
        });

      // F6 saved before this PR → old plain `ref:` form.
      const s1 = await save(f6, "legacy");
      const s2 = await save(f6, "new");
      const plainLeft = (await accountRows(userId, accountId)).filter(
        (row) => row.importHash && !row.importHash.includes(":ref:servicer:"),
      );
      expect(plainLeft).toEqual([]);
      const s3 = await save(f7, "new");
      const s4 = await save(f7, "new");
      const out = [s1, s2, s3, s4];
      for (const step of out) expect(step.failed).toBe(0);
      expect(out.map((step) => step.created.length)).toEqual(want);
      expect(s4.skipped).toBe(150);
    }, 180_000);
  }

  it("S2-3: new form already stored (on another account) → exact match, old plain row untouched, no error", async () => {
    const { userId, a, b } = await twoAccounts("ih-upg-taken");
    // Old plain row on A; its new-form string already sits on B. The unique
    // index is (user, import_hash), so the plain row must not be upgraded.
    await createBudgetTransaction(userId, { ...line(a, 9, "legacy") });
    await withUserDb(userId, async (db) => {
      await db.insert(budgetTransactions).values({
        userId,
        date: DATE,
        payee: "SYNTH moved",
        amount: String(AMOUNT),
        flow: "expense",
        category: "Groceries",
        accountId: b,
        importHash: line(a, 9).importHash,
      });
    });
    const again = await createBudgetTransactionsBulk(userId, {
      transactions: [line(a, 9)],
    });
    expect(again.failed).toBe(0);
    expect(again.created).toHaveLength(0);
    expect((await accountRows(userId, a)).map((row) => row.importHash)).toEqual(
      [line(a, 9, "legacy").importHash],
    );
  }, 60_000);

  // S2-4: server accept with a different last-4 (Fix 3) — DB path. Mirrors
  // budget-reconcile-shared.test.ts "cross-account Abschluss fees": two Holen
  // fee rows (unrelated `bankais:` ids) on two account records.
  async function abschlussTwins(label: string, last4B: string) {
    const { userId, a, b } = await twoAccounts(label);
    await withUserDb(userId, async (db) => {
      await db
        .update(accounts)
        .set({ ibanLast4: "0001" })
        .where(eq(accounts.id, a));
      await db
        .update(accounts)
        .set({ ibanLast4: last4B })
        .where(eq(accounts.id, b));
    });
    return { userId, a, b };
  }

  const abschluss = {
    date: "2023-06-30",
    payee: "ABSCHLUSS PER",
    amount: 9.5,
    flow: "expense" as const,
    category: "Fees",
  };

  for (const sameLast4 of [false, true]) {
    it(`S2-4: accept ABSCHLUSS PER Holen twins on two Giros, ${sameLast4 ? "same last-4 → accepted" : "different last-4 → refused, no pair"}`, async () => {
      const { userId, a, b } = await abschlussTwins(
        `ih-acc-${sameLast4 ? "same" : "diff"}`,
        sameLast4 ? "0001" : "0002",
      );
      const keep = await createBudgetTransaction(userId, {
        ...abschluss,
        accountId: a,
        importHash: "bankais:finapi:tx-synth-abschluss-a",
      });
      const drop = await createBudgetTransaction(userId, {
        ...abschluss,
        accountId: b,
        importHash: "bankais:finapi:tx-synth-abschluss-b",
      });
      const accept = acceptBudgetReconcilePairs(userId, {
        pairs: [{ keepId: keep.id, dropId: drop.id }],
      });
      if (sameLast4) {
        const updated = await accept;
        expect(updated.map((row) => row.id).sort()).toEqual(
          [keep.id, drop.id].sort(),
        );
      } else {
        // A refused pair is skipped; nothing accepted → INVALID_RECONCILE_PAIR.
        await expect(accept).rejects.toThrow("INVALID_RECONCILE_PAIR");
      }
      const keepAfter = (await accountRows(userId, a))[0];
      const dropAfter = (await accountRows(userId, b))[0];
      expect(keepAfter?.cleared).toBe(false);
      expect(dropAfter?.cleared).toBe(sameLast4);
      expect(keepAfter?.importHash).toBe("bankais:finapi:tx-synth-abschluss-a");
    }, 60_000);
  }

  // S2-11: the accept re-check derives last-4 like the Konten sheet (stored
  // value, else the IBAN tail). An account with an IBAN and no stored last-4
  // must pair with a twin that shares its tail.
  it("S2-11: accept pairs an IBAN-only account with a same-tail account (last-4 derived from the IBAN)", async () => {
    const { userId, a, b } = await abschlussTwins("ih-acc-iban-only", "0071");
    await withUserDb(userId, async (db) => {
      await db
        .update(accounts)
        .set({ iban: "DE00000000000000000071", ibanLast4: null })
        .where(eq(accounts.id, a));
    });
    const keep = await createBudgetTransaction(userId, {
      ...abschluss,
      accountId: a,
      importHash: "bankais:finapi:tx-synth-s211-a",
    });
    const drop = await createBudgetTransaction(userId, {
      ...abschluss,
      accountId: b,
      importHash: "bankais:finapi:tx-synth-s211-b",
    });
    const updated = await acceptBudgetReconcilePairs(userId, {
      pairs: [{ keepId: keep.id, dropId: drop.id }],
    });
    expect(updated.map((row) => row.id).sort()).toEqual(
      [keep.id, drop.id].sort(),
    );
    expect((await accountRows(userId, b))[0]?.cleared).toBe(true);
  }, 60_000);

  it("pin S2-4: CAMT servicer twins with distinct refs stay apart even on the same last-4", async () => {
    const { userId, a, b } = await abschlussTwins("ih-acc-camt", "0001");
    const fee: BankCsvDupImpactRow = {
      date: abschluss.date,
      amount: abschluss.amount,
      description: "ABSCHLUSS PER 30.06.2023",
      flow: "expense",
      category: abschluss.category,
      refSource: "servicer",
    };
    const keep = await createBudgetTransaction(userId, {
      ...fixtureLine({ ...fee, ref: "REF000901" }, a),
    });
    const drop = await createBudgetTransaction(userId, {
      ...fixtureLine({ ...fee, ref: "REF000902" }, b),
    });
    await expect(
      acceptBudgetReconcilePairs(userId, {
        pairs: [{ keepId: keep.id, dropId: drop.id }],
      }),
    ).rejects.toThrow("INVALID_RECONCILE_PAIR");
    expect((await accountRows(userId, b))[0]?.cleared).toBe(false);
  }, 60_000);

  it("S2-1 preview join: statementSource is camt / csv / null, and another user's statement is null", async () => {
    const { userId, accountId } = await setup("ih-s21-src");
    const other = await registerEphemeralCaptain("ih-s21-other");
    userIds.push(other.id);
    const otherAccountId = await createBankCashAccount(
      other.id,
      `vitest-ih-s21-other-${Date.now()}`,
    );
    const stmt = {
      integrityStatus: "balanced" as const,
      periodEnd: "2023-08-31",
      currency: "EUR",
      txCount: 1,
    };
    const camt = await createAccountStatement(userId, {
      accountId,
      source: "camt",
      fileLabel: "SYNTH CAMT",
      ...stmt,
    });
    const csv = await createAccountStatement(userId, {
      accountId,
      source: "csv",
      fileLabel: "SYNTH CSV",
      ...stmt,
    });
    const foreign = await createAccountStatement(other.id, {
      accountId: otherAccountId,
      source: "camt",
      fileLabel: "SYNTH OTHER",
      ...stmt,
    });
    const kinds = [
      { n: 801, statementId: camt.id, want: "camt" as const },
      { n: 802, statementId: csv.id, want: "csv" as const },
      { n: 803, statementId: undefined, want: null },
      { n: 804, statementId: foreign.id, want: null },
    ];
    const seed = await createBudgetTransactionsBulk(userId, {
      transactions: kinds.map(({ n, statementId }) => ({
        ...line(accountId, n, "legacy"),
        ...(statementId ? { statementId } : {}),
      })),
    });
    expect(seed.failed).toBe(0);
    expect(seed.created).toHaveLength(4);

    const rows = await getBudgetTransactions(userId, {
      year: 2023,
      month: 8,
      importImpact: true,
    });
    const byHash = new Map(
      rows.map((row) => [row.importHash, row.statementSource ?? null]),
    );
    for (const { n, want } of kinds) {
      expect(byHash.get(line(accountId, n, "legacy").importHash)).toBe(want);
    }
  }, 60_000);

  it("S2-1 preview tally on F6-legacy → F7 is 60/90, same as persist", async () => {
    const { userId, accountId } = await setup("ih-s21-f7");
    const statement = await createAccountStatement(userId, {
      accountId,
      source: "camt",
      integrityStatus: "balanced",
      periodEnd: "2023-08-31",
      currency: "EUR",
      txCount: 150,
      fileLabel: "SYNTH F6 CAMT",
    });
    const f6 = fixtureF6().rows;
    const f7 = fixtureF7Legacy().rows;
    const seed = await createBudgetTransactionsBulk(userId, {
      transactions: f6.map((row) => ({
        ...fixtureLine(row, accountId, "legacy"),
        statementId: statement.id,
      })),
    });
    expect(seed.created).toHaveLength(150);

    const existing = await getBudgetTransactions(userId, {
      year: 2023,
      month: 8,
      importImpact: true,
    });
    expect(existing).toHaveLength(150);
    expect(existing.every((row) => row.statementSource === "camt")).toBe(true);
    const marks = markBankCsvImportRows(f7, existing, {
      includeExpenses: true,
      includeIncome: true,
      excludeAccountTransfers: false,
      accountId,
    });
    const add = marks.filter((mark) => mark === "save").length;
    expect({ add, skip: marks.length - add }).toEqual({ add: 60, skip: 90 });

    const persist = await createBudgetTransactionsBulk(userId, {
      transactions: f7.map((row) => fixtureLine(row, accountId, "new")),
    });
    expect(persist.failed).toBe(0);
    expect(persist.created).toHaveLength(60);
    expect(persist.skipped).toBe(90);
  }, 120_000);

  // F7b: a Holen/manual slot row stands for one bank line (linked_import_hash).
  const IMPACT_OPTIONS = {
    includeExpenses: true,
    includeIncome: true,
    excludeAccountTransfers: false,
  };

  async function previewImpact(
    userId: string,
    accountId: string,
    rows: BankCsvDupImpactRow[],
  ) {
    const existing = await getBudgetTransactions(userId, {
      year: 2023,
      month: 8,
      importImpact: true,
    });
    return analyzeBankCsvDupImpact(rows, existing, {
      ...IMPACT_OPTIONS,
      accountId,
    });
  }

  /** Preview then persist; returns both so preview == persist is checked. */
  async function previewAndSave(
    userId: string,
    accountId: string,
    rows: BankCsvDupImpactRow[],
  ) {
    const impact = await previewImpact(userId, accountId, rows);
    const saved = await createBudgetTransactionsBulk(userId, {
      transactions: rows.map((row) => fixtureLine(row, accountId)),
    });
    expect(saved.failed).toBe(0);
    return { impact, saved };
  }

  const holenHash = (accountId: string, n: number) =>
    `bankais:synth:${accountId}:${DATE}:REF${pad(n)}`;

  /** Two earlier rows on the key, oldest first: Holen or manual. */
  const SEED_CREATED_AT_MS = Date.parse("2026-12-01T10:00:00.000Z");

  async function seedEarlierRows(
    userId: string,
    accountId: string,
    earlier: "holen" | "manual",
    ns: readonly number[] = [1, 2],
  ) {
    for (const n of ns) {
      // Explicit, distinct created_at (1 s apart, row n older than n+1), so
      // "oldest first" never depends on a same-millisecond tie.
      const createdAt = new Date(SEED_CREATED_AT_MS + n * 1000);
      if (earlier === "manual") {
        const row = await createBudgetTransaction(userId, {
          date: DATE,
          payee: `SYNTH manual ${n}`,
          amount: AMOUNT,
          flow: "expense",
          category: "Groceries",
          accountId,
        });
        await withUserDb(userId, (db) =>
          db
            .update(budgetTransactions)
            .set({ createdAt })
            .where(
              and(
                eq(budgetTransactions.userId, userId),
                eq(budgetTransactions.id, row.id),
              ),
            ),
        );
        continue;
      }
      await withUserDb(userId, (db) =>
        db.insert(budgetTransactions).values({
          userId,
          date: DATE,
          payee: `SYNTH Umsatz ${n}`,
          amount: String(AMOUNT),
          flow: "expense",
          category: "Groceries",
          accountId,
          importHash: holenHash(accountId, n),
          createdAt,
        }),
      );
    }
  }

  function slotRows(userId: string, accountId: string, withLink = true) {
    return withUserDb(userId, (db) =>
      db
        .select({
          id: budgetTransactions.id,
          importHash: budgetTransactions.importHash,
          ...(withLink
            ? { linkedImportHash: budgetTransactions.linkedImportHash }
            : {}),
          payee: budgetTransactions.payee,
          createdAt: budgetTransactions.createdAt,
        })
        .from(budgetTransactions)
        .where(
          and(
            eq(budgetTransactions.userId, userId),
            eq(budgetTransactions.accountId, accountId),
          ),
        )
        // Deterministic read: created_at, then id (no heap-order dependence).
        .orderBy(asc(budgetTransactions.createdAt), asc(budgetTransactions.id)),
    ).then((rows) =>
      rows.filter(
        (row) =>
          row.importHash == null || row.importHash.startsWith("bankais:"),
      ),
    );
  }

  const primaryOf = (row: BankCsvDupImpactRow, accountId: string) =>
    fixtureLine(row, accountId).importHash;

  for (const earlier of ["holen", "manual"] as const) {
    it(`F7b red-before (${earlier}): F6 saved → F6 again links 2 → F7 = 60 → F7 again 0 → F6 again 0/0`, async () => {
      const { userId, accountId } = await setup(`ih-f7b-${earlier}`);
      const f6 = fixtureF6().rows;
      const f7 = fixtureF7aNew().rows;
      // Ledger after the F6 save before this fix: 43 key lines + 105 unique.
      const seed = await createBudgetTransactionsBulk(userId, {
        transactions: f6.slice(2).map((row) => fixtureLine(row, accountId)),
      });
      expect(seed.created).toHaveLength(148);
      await seedEarlierRows(userId, accountId, earlier);
      const before = await slotRows(userId, accountId, false);
      expect(before).toHaveLength(2);
      // Seeded oldest-first with distinct created_at: the order is not a tie.
      expect(before[0]?.createdAt.getTime()).toBeLessThan(
        before[1]?.createdAt.getTime() ?? 0,
      );

      const steps = [];
      for (const rows of [f6, f7, f7, f6]) {
        steps.push(await previewAndSave(userId, accountId, rows));
      }
      expect(steps.map((step) => step.saved.created.length)).toEqual([
        0, 60, 0, 0,
      ]);
      expect(steps.map((step) => step.impact.newCount)).toEqual([0, 60, 0, 0]);
      expect(steps.map((step) => step.impact.linkCount)).toEqual([2, 0, 0, 0]);
      expect(steps.map((step) => step.saved.linked)).toEqual([2, 0, 0, 0]);

      const after = await slotRows(userId, accountId);
      expect(after.map((row) => row.id)).toEqual(before.map((row) => row.id));
      // Holen import_hash byte-identical; payee untouched.
      expect(after.map((row) => row.importHash)).toEqual(
        before.map((row) => row.importHash),
      );
      expect(after.map((row) => row.payee)).toEqual(
        before.map((row) => row.payee),
      );
      // Oldest row → first skipped line.
      expect(after.map((row) => row.linkedImportHash)).toEqual([
        primaryOf(f6[0] as BankCsvDupImpactRow, accountId),
        primaryOf(f6[1] as BankCsvDupImpactRow, accountId),
      ]);
      expect(
        centsSum(
          (await accountRows(userId, accountId)).filter(
            (row) => Number(row.amount) === AMOUNT,
          ),
        ),
      ).toBe(60 * Math.round(AMOUNT * 100));

      // Unique (user_id, linked_import_hash): a second row cannot take it.
      const fileRow = (await accountRows(userId, accountId)).find(
        (row) => row.importHash?.startsWith("bankcsv:") ?? false,
      );
      await expect(
        withUserDb(userId, (db) =>
          db
            .update(budgetTransactions)
            .set({ linkedImportHash: after[0]?.linkedImportHash ?? null })
            .where(eq(budgetTransactions.id, fileRow?.id ?? "")),
        ),
      ).rejects.toThrow();
    }, 240_000);
  }

  it("F7b prod order (Holen): F7 saved first (13 key lines) → F6 again links 2 → F7 again = 2 → F7 again 0", async () => {
    const { userId, accountId } = await setup("ih-f7b-prod");
    const f6 = fixtureF6().rows;
    const f7 = fixtureF7aNew().rows;
    // F6 and F7 both saved before this fix (F7: 13 key lines + 45 unique).
    const seed = await createBudgetTransactionsBulk(userId, {
      transactions: [...f6.slice(2), ...f7.slice(2, 60)].map((row) =>
        fixtureLine(row, accountId),
      ),
    });
    expect(seed.created).toHaveLength(148 + 58);
    await seedEarlierRows(userId, accountId, "holen");

    const steps = [];
    for (const rows of [f6, f7, f7]) {
      steps.push(await previewAndSave(userId, accountId, rows));
    }
    expect(steps.map((step) => step.saved.created.length)).toEqual([0, 2, 0]);
    expect(steps.map((step) => step.impact.newCount)).toEqual([0, 2, 0]);
    expect(steps.map((step) => step.impact.linkCount)).toEqual([2, 0, 0]);
    expect(steps.map((step) => step.saved.linked)).toEqual([2, 0, 0]);
    const keyRows = (await accountRows(userId, accountId)).filter(
      (row) => Number(row.amount) === AMOUNT,
    );
    expect(keyRows).toHaveLength(60);
  }, 240_000);

  it("F7b: 1 Holen + 2 content-hash rows, 3 skipped ref lines → exactly 1 link; rerun links 0", async () => {
    const { userId, accountId } = await setup("ih-f7b-one");
    for (const n of [901, 902]) {
      await createBudgetTransaction(userId, {
        date: DATE,
        payee: `SYNTH content ${n}`,
        amount: AMOUNT,
        flow: "expense",
        category: "Groceries",
        accountId,
        importHash: `bankcsv:${DATE}|-${AMOUNT}|synth content ${n}`,
      });
    }
    await seedEarlierRows(userId, accountId, "holen", [900]);
    const lines = fixtureF6().rows.slice(0, 3);
    const first = await previewAndSave(userId, accountId, lines);
    expect(first.saved.created).toHaveLength(0);
    expect(first.saved.skipped).toBe(3);
    expect(first.impact.linkCount).toBe(1);
    expect(first.saved.linked).toBe(1);
    const again = await previewAndSave(userId, accountId, lines);
    expect(again.saved.created).toHaveLength(0);
    expect(again.impact.linkCount).toBe(0);
    expect(again.saved.linked).toBe(0);
    const linked = (await slotRows(userId, accountId)).filter(
      (row) => row.linkedImportHash,
    );
    expect(linked.map((row) => row.importHash)).toEqual([
      holenHash(accountId, 900),
    ]);
    const content = await withUserDb(userId, (db) =>
      db
        .select({ linkedImportHash: budgetTransactions.linkedImportHash })
        .from(budgetTransactions)
        .where(
          and(
            eq(budgetTransactions.userId, userId),
            eq(budgetTransactions.accountId, accountId),
          ),
        ),
    );
    expect(content.filter((row) => row.linkedImportHash)).toHaveLength(1);
  }, 120_000);

  it("F7b other-user isolation: another user's Holen/manual row on this account/date/amount is not linked or counted", async () => {
    const { userId, accountId } = await setup("ih-f7b-iso");
    const other = await registerEphemeralCaptain("ih-f7b-iso-other");
    userIds.push(other.id);
    await withUserDb(other.id, async (db) => {
      await db.insert(budgetTransactions).values({
        userId: other.id,
        date: DATE,
        payee: "SYNTH other Holen",
        amount: String(AMOUNT),
        flow: "expense",
        category: "Groceries",
        accountId,
        importHash: holenHash(accountId, 1),
      });
      await db.insert(budgetTransactions).values({
        userId: other.id,
        date: DATE,
        payee: "SYNTH other manual",
        amount: String(AMOUNT),
        flow: "expense",
        category: "Groceries",
        accountId,
      });
    });
    const lines = fixtureF6().rows.slice(0, 2);
    const step = await previewAndSave(userId, accountId, lines);
    expect(step.impact.newCount).toBe(2);
    expect(step.impact.linkCount).toBe(0);
    expect(step.saved.created).toHaveLength(2);
    expect(step.saved.linked).toBe(0);
    const foreign = await withUserDb(other.id, (db) =>
      db
        .select({ linkedImportHash: budgetTransactions.linkedImportHash })
        .from(budgetTransactions)
        .where(eq(budgetTransactions.userId, other.id)),
    );
    expect(foreign).toHaveLength(2);
    expect(foreign.every((row) => row.linkedImportHash == null)).toBe(true);
  }, 120_000);

  // a linked row still protects other formats of its booking.
  const csvExport = (rows: readonly BankCsvDupImpactRow[], withRef: boolean) =>
    rows.map((row, index): BankCsvDupImpactRow => {
      const { ref: _ref, refSource: _kind, ...rest } = row;
      return {
        ...rest,
        description: `CSV ${row.description}`,
        hashDescription: undefined,
        ...(withRef ? { ref: `CSV${pad(index + 1)}` } : {}),
      };
    });

  async function linkedF6Ledger(userId: string, accountId: string) {
    const f6 = fixtureF6().rows;
    await createBudgetTransactionsBulk(userId, {
      transactions: f6.slice(2).map((row) => fixtureLine(row, accountId)),
    });
    await seedEarlierRows(userId, accountId, "holen");
    const link = await previewAndSave(userId, accountId, f6);
    expect([link.saved.created.length, link.saved.linked]).toEqual([0, 2]);
    return f6;
  }

  for (const withRef of [false, true]) {
    it(`F7b R2 S2-1 red-before: F6 links 2 Holen rows → ${withRef ? "CSV-ref" : "refless"} CSV export of 18.08 → 0 new (preview == persist)`, async () => {
      const { userId, accountId } = await setup(`ih-f7b-csv-${withRef}`);
      const f6 = await linkedF6Ledger(userId, accountId);
      const keyLines = f6.filter((row) => row.amount === AMOUNT);
      expect(keyLines).toHaveLength(45);
      const csv = await previewAndSave(
        userId,
        accountId,
        csvExport(keyLines, withRef),
      );
      expect(csv.impact.newCount).toBe(0);
      expect(csv.saved.created).toHaveLength(0);
      expect([csv.impact.linkCount, csv.saved.linked]).toEqual([0, 0]);
      // F7 still adds its 15 key lines + 45 unique (linked rows are servicer slots).
      const f7 = await previewAndSave(userId, accountId, fixtureF7aNew().rows);
      expect([f7.impact.newCount, f7.saved.created.length]).toEqual([60, 60]);
      const keyRows = (await accountRows(userId, accountId)).filter(
        (row) => Number(row.amount) === AMOUNT,
      );
      expect(keyRows).toHaveLength(60);
    }, 240_000);
  }

  it("F7b R2 S2-1 red-before (mirror): CSV-ref export links 2 → CAMT F6 again → 0 new", async () => {
    const { userId, accountId } = await setup("ih-f7b-csv-mirror");
    const f6 = fixtureF6().rows;
    await createBudgetTransactionsBulk(userId, {
      transactions: f6.slice(2).map((row) => fixtureLine(row, accountId)),
    });
    await seedEarlierRows(userId, accountId, "holen");
    const keyLines = f6.filter((row) => row.amount === AMOUNT);
    const csv = await previewAndSave(
      userId,
      accountId,
      csvExport(keyLines, true),
    );
    expect([csv.impact.newCount, csv.impact.linkCount]).toEqual([0, 2]);
    expect([csv.saved.created.length, csv.saved.linked]).toEqual([0, 2]);
    const camt = await previewAndSave(userId, accountId, f6);
    expect([camt.impact.newCount, camt.saved.created.length]).toEqual([0, 0]);
  }, 240_000);

  // the link follows the row on move and merge.
  it("F7b R2 S2-2 red-before: link → move all rows to B → B-file F6 → 0 new, link rewritten to B", async () => {
    const { userId, a, b } = await twoAccounts("ih-f7b-move");
    const f6 = await linkedF6Ledger(userId, a);
    const before = await slotRows(userId, a);
    const ids = (await accountRows(userId, a)).map((row) => row.id);
    await moveBudgetTransactionsToAccount(userId, ids, b);
    const moved = await slotRows(userId, b);
    expect(moved.map((row) => row.linkedImportHash)).toEqual(
      before.map((row) =>
        rewriteBankCsvRefKeyAccount(row.linkedImportHash ?? "", a, b),
      ),
    );
    const again = await previewAndSave(userId, b, f6);
    expect([again.impact.newCount, again.saved.created.length]).toEqual([0, 0]);
    expect(again.saved.linked).toBe(0);
  }, 240_000);

  it("F7b R2 S2-2 red-before: link → merge A into B → A-file lines 1–2 (retargeted) → 0 new, link rewritten to B", async () => {
    const { userId, a, b } = await twoAccounts("ih-f7b-merge");
    const f6 = await linkedF6Ledger(userId, a);
    const before = await slotRows(userId, a);
    await applyAccountMerge({
      actorUserId: userId,
      keepAccountId: b,
      dropAccountId: a,
    });
    const merged = await slotRows(userId, b);
    expect(merged.map((row) => row.linkedImportHash)).toEqual(
      before.map((row) =>
        rewriteBankCsvRefKeyAccount(row.linkedImportHash ?? "", a, b),
      ),
    );
    const late = await createBudgetTransactionsBulk(userId, {
      transactions: f6.slice(0, 2).map((row) => fixtureLine(row, a)),
    });
    expect(late.failed).toBe(0);
    expect(late.created).toHaveLength(0);
  }, 240_000);
});
