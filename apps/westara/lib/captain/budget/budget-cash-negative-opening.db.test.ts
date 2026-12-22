/**
 * #388 S3-2 / S3-3 on real Postgres: an opening_balance stored with an
 * unsigned amount_eur (123.45) and a negative quantity (−123.45) reads
 * −123.45 in the Bargeld balance reader and in the logbook EUR sum.
 * Skips when DATABASE_URL is unset. Synthetic captain only.
 */
import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { loadCashWalletBalances } from "@/lib/captain/accounts/cash-wallet-balance";
import { signedTransactionAmountEurSum } from "@/lib/captain/reports/transaction-amount-sql";
import { withUserDb } from "@/lib/db";
import { transactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("negative cash opening (S3-2, S3-3)", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) await deleteTestUser(userId);
  });

  async function seed(label: string, quantity: string) {
    const captain = await registerEphemeralCaptain(label);
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `${label}-${Date.now()}`,
      { name: "SYNTH Kreditkartenkonto" },
    );
    await withUserDb(captain.id, (db) =>
      db.insert(transactions).values({
        userId: captain.id,
        accountId,
        symbol: "EUR",
        transactionType: "opening_balance",
        quantity,
        price: "1",
        amount: "123.45",
        amountEur: "123.45",
        currency: "EUR",
        transactionDate: "2030-03-01",
      }),
    );
    return { userId: captain.id, accountId };
  }

  async function sqlSum(userId: string, accountId: string): Promise<number> {
    const [row] = await withUserDb(userId, (db) =>
      db
        .select({ total: signedTransactionAmountEurSum })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, userId),
            eq(transactions.accountId, accountId),
          ),
        ),
    );
    return Number(row?.total);
  }

  it("quantity −123.45 → −123.45 in the balance reader and the SQL sum", async () => {
    const { userId, accountId } = await seed("neg-open", "-123.45");
    const balances = await withUserDb(userId, (db) =>
      loadCashWalletBalances(db, [userId], [accountId]),
    );
    expect(balances.get(accountId)).toBe(-123.45);
    expect(await sqlSum(userId, accountId)).toBe(-123.45);
  }, 60_000);

  it("quantity +123.45 → +123.45 (control)", async () => {
    const { userId, accountId } = await seed("pos-open", "123.45");
    const balances = await withUserDb(userId, (db) =>
      loadCashWalletBalances(db, [userId], [accountId]),
    );
    expect(balances.get(accountId)).toBe(123.45);
    expect(await sqlSum(userId, accountId)).toBe(123.45);
  }, 60_000);
});
