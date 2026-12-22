import { afterAll, describe, expect, it } from "vitest";

import { isDomainErrorCode } from "@/lib/api/domain-error-shared";
import { generateImportHash } from "@/lib/captain/ai/bank-csv-types-shared";
import {
  createBudgetTransaction,
  createBudgetTransactionsBulk,
  updateBudgetTransaction,
} from "@/lib/captain/budget/budget-transactions";
import {
  createBankCashAccount,
  createBtcWalletAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("budget transaction account ownership", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  it("rejects create, bulk, and patch with a foreign account id", async () => {
    const [owner, stranger] = await Promise.all([
      registerEphemeralCaptain("budget-acct-owner"),
      registerEphemeralCaptain("budget-acct-stranger"),
    ]);
    userIds.push(owner.id, stranger.id);

    const foreignAccountId = await createBankCashAccount(
      owner.id,
      `vitest-foreign-${Date.now()}`,
    );

    const createInput = {
      date: "2026-08-12",
      payee: "Foreign account",
      amount: 8.5,
      category: "Groceries",
      flow: "expense" as const,
      accountId: foreignAccountId,
    };

    await expect(
      createBudgetTransaction(stranger.id, createInput),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "ACCOUNT_NOT_FOUND"),
    );

    await expect(
      createBudgetTransactionsBulk(stranger.id, {
        transactions: [createInput],
      }),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "ACCOUNT_NOT_FOUND"),
    );

    const ownAccountId = await createBankCashAccount(
      stranger.id,
      `vitest-own-${Date.now()}`,
    );
    const row = await createBudgetTransaction(stranger.id, {
      ...createInput,
      accountId: ownAccountId,
    });

    await expect(
      updateBudgetTransaction(stranger.id, row.id, {
        accountId: foreignAccountId,
      }),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "ACCOUNT_NOT_FOUND"),
    );
  }, 30_000);

  it("rejects create and patch onto a BTC host", async () => {
    const captain = await registerEphemeralCaptain("budget-acct-btc");
    userIds.push(captain.id);
    const dataId = captain.id;
    const btcAccountId = await createBtcWalletAccount(
      dataId,
      `vitest-btc-${Date.now()}`,
    );
    const cashAccountId = await createBankCashAccount(
      dataId,
      `vitest-cash-${Date.now()}`,
    );

    const createInput = {
      date: "2026-08-12",
      payee: "BTC host",
      amount: 8.5,
      category: "Groceries",
      flow: "expense" as const,
      accountId: btcAccountId,
    };

    await expect(
      createBudgetTransaction(captain.id, createInput),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "ACCOUNT_NOT_FOUND"),
    );

    const row = await createBudgetTransaction(captain.id, {
      ...createInput,
      accountId: cashAccountId,
    });

    await expect(
      updateBudgetTransaction(captain.id, row.id, {
        accountId: btcAccountId,
      }),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "ACCOUNT_NOT_FOUND"),
    );
  }, 30_000);
  it("rescopes the import key when an imported booking changes Konto (PATCH)", async () => {
    const captain = await registerEphemeralCaptain("budget-acct-move");
    userIds.push(captain.id);
    const stamp = Date.now();
    const fromId = await createBankCashAccount(
      captain.id,
      `vitest-from-${stamp}`,
    );
    const toId = await createBankCashAccount(captain.id, `vitest-to-${stamp}`);
    const usdId = await createBankCashAccount(
      captain.id,
      `vitest-usd-${stamp}`,
      {
        nativeCurrency: "USD",
      },
    );
    // Synthetic bank line, no real data.
    const line = {
      date: "2026-05-14",
      amount: 42.1,
      description: "Synthetic Grocer 0001",
      flow: "expense" as const,
      ref: "SYNTH-REF-0001",
    };
    const row = await createBudgetTransaction(captain.id, {
      date: line.date,
      payee: line.description,
      amount: line.amount,
      category: "Groceries",
      flow: "expense",
      accountId: fromId,
      importHash: generateImportHash({ ...line, accountKeyScope: fromId }),
    });

    await expect(
      updateBudgetTransaction(captain.id, row.id, { accountId: usdId }),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "ACCOUNT_CURRENCY_MISMATCH"),
    );

    const moved = await updateBudgetTransaction(captain.id, row.id, {
      accountId: toId,
      notes: "moved with a note",
    });
    expect(moved?.accountId).toBe(toId);
    expect(moved?.notes).toBe("moved with a note");
    expect(moved?.importHash).toBe(
      generateImportHash({ ...line, accountKeyScope: toId }),
    );

    // Re-importing the same bank line onto the new Konto is recognised.
    await expect(
      createBudgetTransaction(captain.id, {
        date: line.date,
        payee: line.description,
        amount: line.amount,
        category: "Groceries",
        flow: "expense",
        accountId: toId,
        importHash: generateImportHash({ ...line, accountKeyScope: toId }),
      }),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "DUPLICATE_IMPORT"),
    );

    // A second booking with the same bank line back on the source Konto
    // makes the move back collide: refused, nothing changes.
    await createBudgetTransaction(captain.id, {
      date: line.date,
      payee: line.description,
      amount: line.amount,
      category: "Groceries",
      flow: "expense",
      accountId: fromId,
      importHash: generateImportHash({ ...line, accountKeyScope: fromId }),
    });
    await expect(
      updateBudgetTransaction(captain.id, row.id, { accountId: fromId }),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "IMPORT_HASH_CONFLICT"),
    );
  }, 30_000);
});
