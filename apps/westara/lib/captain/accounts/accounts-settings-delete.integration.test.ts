import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/captain/fleet/invalidate-fleet-caches", () => ({
  revalidateFleetBridgeCachesAsync: vi.fn(async () => {}),
}));

import { isDomainErrorCode } from "@/lib/api/domain-error-shared";
import { deleteAccountSettings } from "@/lib/captain/accounts/accounts-settings-delete";
import {
  createBudgetTransaction,
  getBudgetTransaction,
} from "@/lib/captain/budget/budget-transactions";
import { withUserDb } from "@/lib/db";
import { accounts, budgetTransactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  createBtcWalletAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("delete account settings reassign", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  it("moves Actuals onto another cash account then drops the shell", async () => {
    const captain = await registerEphemeralCaptain("acct-del-reassign");
    userIds.push(captain.id);
    const sourceId = await createBankCashAccount(
      captain.id,
      `vitest-src-${Date.now()}`,
    );
    const targetId = await createBankCashAccount(
      captain.id,
      `vitest-tgt-${Date.now()}`,
    );
    const row = await createBudgetTransaction(captain.id, {
      date: "2026-04-02",
      payee: "Bäcker",
      amount: 8.4,
      category: "Groceries",
      flow: "expense",
      accountId: sourceId,
    });

    const result = await deleteAccountSettings(captain.id, sourceId, {
      reassignToAccountId: targetId,
    });
    expect(result).toEqual({ ok: true });

    const moved = await getBudgetTransaction(captain.id, row.id);
    expect(moved?.accountId).toBe(targetId);

    const leftover = await withUserDb(captain.id, async (db) => {
      const [account] = await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.id, sourceId))
        .limit(1);
      const [tx] = await db
        .select({ accountId: budgetTransactions.accountId })
        .from(budgetTransactions)
        .where(eq(budgetTransactions.id, row.id))
        .limit(1);
      return { account, tx };
    });
    expect(leftover.account).toBeUndefined();
    expect(leftover.tx?.accountId).toBe(targetId);
  }, 30_000);

  it("rejects a BTC host and still keeps the source account", async () => {
    const captain = await registerEphemeralCaptain("acct-del-btc");
    userIds.push(captain.id);
    const sourceId = await createBankCashAccount(
      captain.id,
      `vitest-cash-${Date.now()}`,
    );
    const btcId = await createBtcWalletAccount(
      captain.id,
      `vitest-btc-${Date.now()}`,
    );
    const row = await createBudgetTransaction(captain.id, {
      date: "2026-04-03",
      payee: "Markt",
      amount: 3,
      category: "Groceries",
      flow: "expense",
      accountId: sourceId,
    });

    await expect(
      deleteAccountSettings(captain.id, sourceId, {
        reassignToAccountId: btcId,
      }),
    ).rejects.toSatisfy((err: unknown) =>
      isDomainErrorCode(err, "ACCOUNT_REASSIGN_INCOMPATIBLE"),
    );

    const kept = await getBudgetTransaction(captain.id, row.id);
    expect(kept?.accountId).toBe(sourceId);
    const stillThere = await withUserDb(captain.id, async (db) => {
      const [account] = await db
        .select({ id: accounts.id })
        .from(accounts)
        .where(eq(accounts.id, sourceId))
        .limit(1);
      return account;
    });
    expect(stillThere?.id).toBe(sourceId);
  }, 30_000);

  it("wipes Actuals when deleteLinked is set", async () => {
    const captain = await registerEphemeralCaptain("acct-del-wipe");
    userIds.push(captain.id);
    const sourceId = await createBankCashAccount(
      captain.id,
      `vitest-wipe-${Date.now()}`,
    );
    const row = await createBudgetTransaction(captain.id, {
      date: "2026-04-04",
      payee: "Kaffee",
      amount: 2.2,
      category: "Groceries",
      flow: "expense",
      accountId: sourceId,
    });

    const result = await deleteAccountSettings(captain.id, sourceId, {
      deleteLinked: true,
    });
    expect(result).toEqual({ ok: true });

    const gone = await getBudgetTransaction(captain.id, row.id);
    expect(gone).toBeNull();
  }, 30_000);
});
