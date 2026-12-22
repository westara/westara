import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { bankCsvImportKeyCandidates } from "@/lib/captain/ai/bank-csv-types-shared";
import {
  createBudgetTransaction,
  createBudgetTransactionsBulk,
} from "@/lib/captain/budget/budget-transactions";
import { withUserDb } from "@/lib/db";
import { budgetTransactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const TEXT = "ACME AI US Test Person";
const DATE = "2026-11-30";
const AMOUNT = 4.61;

function line(accountId: string, ref: string) {
  const keys = bankCsvImportKeyCandidates({
    date: DATE,
    amount: AMOUNT,
    description: TEXT,
    flow: "expense",
    ref,
    refSource: "servicer",
    accountKeyScope: accountId,
  });
  return {
    date: DATE,
    payee: TEXT,
    amount: AMOUNT,
    flow: "expense" as const,
    category: "Groceries",
    accountId,
    importHash: keys.primary,
    legacyImportHash: keys.legacyClaim,
  };
}

async function storedHashes(userId: string) {
  return withUserDb(userId, async (db) =>
    db
      .select({
        id: budgetTransactions.id,
        importHash: budgetTransactions.importHash,
        accountId: budgetTransactions.accountId,
      })
      .from(budgetTransactions)
      .where(eq(budgetTransactions.userId, userId)),
  );
}

describe.skipIf(!hasDb)("bank csv ref import bulk", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  it("inserts three v2 keys and skips the same file on the next pass", async () => {
    const captain = await registerEphemeralCaptain("csv-ref-bulk");
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `vitest-csv-ref-${Date.now()}`,
    );
    const transactions = [
      line(accountId, "FAKESVCRREF00000001"),
      line(accountId, "FAKESVCRREF00000002"),
      line(accountId, "FAKESVCRREF00000003"),
    ];

    const first = await createBudgetTransactionsBulk(captain.id, {
      transactions,
    });
    expect(first.failed).toBe(0);
    expect(first.skipped).toBe(0);
    expect(first.created).toHaveLength(3);

    const second = await createBudgetTransactionsBulk(captain.id, {
      transactions,
    });
    expect(second.created).toHaveLength(0);
    expect(second.skipped).toBe(3);
    expect(second.failed).toBe(0);
  }, 30_000);

  it("imports the same ref on two accounts of one user", async () => {
    const captain = await registerEphemeralCaptain("csv-ref-accounts");
    userIds.push(captain.id);
    const accountA = await createBankCashAccount(
      captain.id,
      `vitest-csv-a-${Date.now()}`,
    );
    const accountB = await createBankCashAccount(
      captain.id,
      `vitest-csv-b-${Date.now()}`,
    );
    const bulk = await createBudgetTransactionsBulk(captain.id, {
      transactions: [
        line(accountA, "FAKESVCRREF00000009"),
        line(accountB, "FAKESVCRREF00000009"),
      ],
    });
    expect(bulk.failed).toBe(0);
    expect(bulk.skipped).toBe(0);
    expect(bulk.created).toHaveLength(2);
    expect(new Set(bulk.created.map((row) => row.importHash)).size).toBe(2);
  }, 30_000);

  it("upgrades one legacy row and replace keeps it", async () => {
    const captain = await registerEphemeralCaptain("csv-ref-legacy");
    userIds.push(captain.id);
    const accountA = await createBankCashAccount(
      captain.id,
      `vitest-csv-leg-a-${Date.now()}`,
    );
    const accountB = await createBankCashAccount(
      captain.id,
      `vitest-csv-leg-b-${Date.now()}`,
    );
    const first = line(accountA, "FAKESVCRREF00000011");
    const legacy = first.legacyImportHash;
    if (!legacy) throw new Error("missing legacy hash");
    const seeded = await createBudgetTransaction(captain.id, {
      date: DATE,
      payee: TEXT,
      amount: AMOUNT,
      flow: "expense",
      category: "Groceries",
      accountId: accountA,
      importHash: legacy,
    });
    await createBudgetTransaction(captain.id, {
      date: DATE,
      payee: "Decoy line",
      amount: 9,
      flow: "expense",
      category: "Groceries",
      accountId: accountA,
      importHash: "bankcsv:2026-11-30|-9.00|decoy line",
    });
    const other = line(accountB, "FAKESVCRREF00000019");
    await createBudgetTransaction(captain.id, {
      date: DATE,
      payee: TEXT,
      amount: AMOUNT,
      flow: "expense",
      category: "Groceries",
      accountId: accountB,
      importHash: other.importHash,
    });

    const payload = [
      first,
      line(accountA, "FAKESVCRREF00000012"),
      line(accountA, "FAKESVCRREF00000013"),
    ];
    const imported = await createBudgetTransactionsBulk(captain.id, {
      transactions: payload,
      replaceFileImport: true,
    });
    expect(imported.failed).toBe(0);
    expect(imported.skipped).toBe(1);
    expect(imported.created).toHaveLength(2);
    expect(imported.replaced).toBe(1);

    const rows = await storedHashes(captain.id);
    const upgraded = rows.find((row) => row.id === seeded.id);
    expect(upgraded?.importHash).toBe(first.importHash);
    expect(rows.some((row) => row.importHash?.includes("decoy"))).toBe(false);
    expect(rows.some((row) => row.importHash === other.importHash)).toBe(true);

    const again = await createBudgetTransactionsBulk(captain.id, {
      transactions: payload,
    });
    expect(again.created).toHaveLength(0);
    expect(again.skipped).toBe(3);
    expect(again.failed).toBe(0);
    const replaced = await createBudgetTransactionsBulk(captain.id, {
      transactions: payload,
      replaceFileImport: true,
    });
    expect(replaced.created).toHaveLength(0);
    expect(replaced.replaced).toBe(0);
    expect(replaced.failed).toBe(0);
    const after = await storedHashes(captain.id);
    expect(after.some((row) => row.id === seeded.id)).toBe(true);
    expect(after.some((row) => row.importHash === other.importHash)).toBe(true);
  }, 30_000);

  it("counts a rejected category as failed, not already there", async () => {
    const captain = await registerEphemeralCaptain("csv-ref-failed");
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `vitest-csv-fail-${Date.now()}`,
    );
    const good = line(accountId, "FAKESVCRREF00000021");
    const bad = {
      ...line(accountId, "FAKESVCRREF00000022"),
      category: "Not A Real Category Zzz",
    };
    const bulk = await createBudgetTransactionsBulk(captain.id, {
      transactions: [good, bad],
    });
    expect(bulk.created).toHaveLength(1);
    expect(bulk.skipped).toBe(0);
    expect(bulk.failed).toBe(1);
  }, 30_000);
});
