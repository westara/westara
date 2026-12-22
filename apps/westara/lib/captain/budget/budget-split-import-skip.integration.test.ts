import { afterAll, describe, expect, it } from "vitest";

import { generateImportHash } from "@/lib/captain/ai/bank-csv-types-shared";
import { splitBudgetTransaction } from "@/lib/captain/budget/budget-split";
import {
  createBudgetTransaction,
  createBudgetTransactionsBulk,
  getBudgetTransaction,
  getBudgetTransactions,
} from "@/lib/captain/budget/budget-transactions";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("Actuals split import / Holen skip maps", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  it("skips Holen vendor-id and remint of the identity, not a €40 leg", async () => {
    const captain = await registerEphemeralCaptain("split-holen-skip");
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `vitest-split-holen-${Date.now()}`,
    );
    const identityHash = "bankais:finapi:PA:441:amazon-1";
    const created = await createBudgetTransaction(captain.id, {
      date: "2026-09-01",
      payee: "Amazon EU",
      amount: 87.43,
      flow: "expense",
      category: "Other",
      accountId,
      importHash: identityHash,
    });
    await splitBudgetTransaction(captain.id, created.id, {
      parts: [{ amount: 40, category: "Groceries" }],
      remainderCategory: "Home & Repairs",
    });

    const sameVendor = await createBudgetTransactionsBulk(captain.id, {
      transactions: [
        {
          date: "2026-09-01",
          payee: "Amazon EU",
          amount: 87.43,
          flow: "expense",
          category: "Other",
          accountId,
          importHash: identityHash,
        },
      ],
    });
    expect(sameVendor.skipped).toBe(1);
    expect(sameVendor.created).toHaveLength(0);

    const remint = await createBudgetTransactionsBulk(captain.id, {
      transactions: [
        {
          date: "2026-09-01",
          payee: "Amazon EU",
          amount: 87.43,
          flow: "expense",
          category: "Other",
          accountId,
          importHash: "bankais:finapi:PA:999:amazon-remint",
        },
      ],
    });
    expect(remint.skipped).toBe(1);
    expect(remint.created).toHaveLength(0);

    const coffee = await createBudgetTransactionsBulk(captain.id, {
      transactions: [
        {
          date: "2026-09-01",
          payee: "Cafe Central",
          amount: 40,
          flow: "expense",
          category: "Restaurants",
          accountId,
          importHash: "bankais:finapi:PA:441:coffee-1",
        },
      ],
    });
    expect(coffee.skipped).toBe(0);
    expect(coffee.created).toHaveLength(1);
    expect(coffee.created[0]?.amount).toBe(40);
  }, 45_000);

  it("CSV add-only skips the identity hash; Replace keeps identity+legs; orphan identity cascades", async () => {
    const captain = await registerEphemeralCaptain("split-csv-replace");
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `vitest-split-csv-${Date.now()}`,
    );
    const keepHash = generateImportHash({
      date: "2026-09-02",
      amount: 87.43,
      description: "Amazon keep",
      flow: "expense",
    });
    const dropHash = generateImportHash({
      date: "2026-09-03",
      amount: 12,
      description: "Amazon drop",
      flow: "expense",
    });
    const keep = await createBudgetTransaction(captain.id, {
      date: "2026-09-02",
      payee: "Amazon keep",
      amount: 87.43,
      flow: "expense",
      category: "Other",
      accountId,
      importHash: keepHash,
    });
    const split = await splitBudgetTransaction(captain.id, keep.id, {
      parts: [{ amount: 40, category: "Groceries" }],
      remainderCategory: "Clothing",
    });
    const drop = await createBudgetTransaction(captain.id, {
      date: "2026-09-03",
      payee: "Amazon drop",
      amount: 12,
      flow: "expense",
      category: "Other",
      accountId,
      importHash: dropHash,
    });
    const dropSplit = await splitBudgetTransaction(captain.id, drop.id, {
      parts: [{ amount: 5, category: "Groceries" }],
      remainderCategory: "Clothing",
    });

    const addOnly = await createBudgetTransactionsBulk(captain.id, {
      transactions: [
        {
          date: "2026-09-02",
          payee: "Amazon keep",
          amount: 87.43,
          flow: "expense",
          category: "Other",
          accountId,
          importHash: keepHash,
        },
      ],
    });
    expect(addOnly.skipped).toBe(1);
    expect(addOnly.created).toHaveLength(0);

    const beforeReplace = await getBudgetTransaction(captain.id, keep.id);
    const replaced = await createBudgetTransactionsBulk(captain.id, {
      replaceFileImport: true,
      transactions: [
        {
          date: "2026-09-02",
          payee: "Amazon keep\nBestellung 123",
          amount: 87.43,
          flow: "expense",
          category: "Groceries",
          accountId,
          importHash: keepHash,
          importNote: "camt-rerun",
        },
      ],
    });
    expect(replaced.created).toHaveLength(0);
    expect(replaced.replaced).toBe(1);
    expect(replaced.refreshed).toBe(1);

    const keptIdentity = await getBudgetTransaction(captain.id, keep.id);
    expect(keptIdentity?.splitRole).toBe("identity");
    expect(keptIdentity?.payee).toContain("Bestellung 123");
    expect(keptIdentity?.category).toBe(beforeReplace?.category);
    expect(keptIdentity?.importNote).toBe("camt-rerun");
    const keptLeg = await getBudgetTransaction(
      captain.id,
      split.legs[0]?.id ?? "",
    );
    expect(keptLeg?.splitRole).toBe("leg");

    const goneIdentity = await getBudgetTransaction(captain.id, drop.id);
    expect(goneIdentity).toBeNull();
    const goneLeg = await getBudgetTransaction(
      captain.id,
      dropSplit.legs[0]?.id ?? "",
    );
    expect(goneLeg).toBeNull();

    const inbox = await getBudgetTransactions(captain.id, {
      year: 2026,
      month: 9,
    });
    expect(inbox.some((row) => row.id === keep.id)).toBe(false);
    expect(inbox.some((row) => row.id === drop.id)).toBe(false);
    expect(
      inbox.some(
        (row) => row.splitRole === "leg" && row.splitParentId === keep.id,
      ),
    ).toBe(true);
  }, 45_000);
});
