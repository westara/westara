import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { isDomainErrorCode } from "@/lib/api/domain-error-shared";
import {
  createBudgetTransaction,
  getBudgetTransaction,
} from "@/lib/captain/budget/budget-transactions";
import { assignBudgetTransactionsToAccount } from "@/lib/captain/budget/budget-transactions-bulk-assign";
import { withUserDb } from "@/lib/db";
import { accounts } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  createBtcWalletAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("assign budget transactions to account", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  it("re-homes orphan lines onto a live cash account", async () => {
    const captain = await registerEphemeralCaptain("budget-assign-orphan");
    userIds.push(captain.id);
    const staleId = await createBankCashAccount(
      captain.id,
      `vitest-stale-${Date.now()}`,
    );
    const liveId = await createBankCashAccount(
      captain.id,
      `vitest-live-${Date.now()}`,
    );
    const row = await createBudgetTransaction(captain.id, {
      date: "2026-04-01",
      payee: "Taschengeld",
      amount: 14,
      category: "Groceries",
      flow: "expense",
      accountId: staleId,
    });

    await withUserDb(captain.id, async (db) => {
      await db.delete(accounts).where(eq(accounts.id, staleId));
    });

    const assigned = await assignBudgetTransactionsToAccount(
      captain.id,
      [row.id],
      liveId,
    );
    expect(assigned).toBe(1);

    const moved = await getBudgetTransaction(captain.id, row.id);
    expect(moved?.accountId).toBe(liveId);
  }, 30_000);

  it("rejects a BTC host and a foreign cash account", async () => {
    const [owner, stranger] = await Promise.all([
      registerEphemeralCaptain("budget-assign-owner"),
      registerEphemeralCaptain("budget-assign-stranger"),
    ]);
    userIds.push(owner.id, stranger.id);

    const cashId = await createBankCashAccount(
      owner.id,
      `vitest-cash-${Date.now()}`,
    );
    const btcId = await createBtcWalletAccount(
      owner.id,
      `vitest-btc-${Date.now()}`,
    );
    const foreignId = await createBankCashAccount(
      stranger.id,
      `vitest-foreign-${Date.now()}`,
    );
    const row = await createBudgetTransaction(owner.id, {
      date: "2026-04-02",
      payee: "SANEF",
      amount: 5,
      category: "Groceries",
      flow: "expense",
      accountId: cashId,
    });

    await expect(
      assignBudgetTransactionsToAccount(owner.id, [row.id], btcId),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "ACCOUNT_NOT_FOUND"),
    );
    await expect(
      assignBudgetTransactionsToAccount(owner.id, [row.id], foreignId),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "ACCOUNT_NOT_FOUND"),
    );
  }, 30_000);
});
