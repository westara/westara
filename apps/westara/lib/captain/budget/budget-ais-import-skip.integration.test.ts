import { afterAll, describe, expect, it } from "vitest";

import {
  createBudgetTransaction,
  createBudgetTransactionsBulk,
} from "@/lib/captain/budget/budget-transactions";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("AIS Holen importHash skip", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  it("skips a PA-scoped Holen line when a last-4 cousin already exists", async () => {
    const captain = await registerEphemeralCaptain("ais-hash-skip");
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `vitest-ais-skip-${Date.now()}`,
    );

    await createBudgetTransaction(captain.id, {
      date: "2026-07-05",
      payee: "Kartenzahlung\nREWE SAGT DANKE",
      amount: 4.63,
      flow: "expense",
      category: "Groceries",
      accountId,
      importHash: "bankais:finapi:0043:3000010",
    });

    const bulk = await createBudgetTransactionsBulk(captain.id, {
      transactions: [
        {
          date: "2026-07-05",
          payee: "REWE Markt GmbH\nREWE SAGT DANKE",
          amount: 4.63,
          flow: "expense",
          category: "Groceries",
          accountId,
          importHash: "bankais:finapi:PA:991234:3000010",
        },
        {
          date: "2026-07-05",
          payee: "REWE Markt GmbH\nREWE SAGT DANKE",
          amount: 4.63,
          flow: "expense",
          category: "Groceries",
          accountId,
          importHash: "bankais:finapi:PA:991234:3000011",
        },
      ],
    });

    expect(bulk.skipped).toBe(1);
    expect(bulk.created).toHaveLength(1);
    expect(bulk.created[0]?.importHash).toBe(
      "bankais:finapi:PA:991234:3000011",
    );
  }, 30_000);

  it("does not skip a PA hash from a different vendor account id", async () => {
    const captain = await registerEphemeralCaptain("ais-pa-account");
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `vitest-ais-pa-${Date.now()}`,
    );

    await createBudgetTransaction(captain.id, {
      date: "2026-07-06",
      payee: "Netflix",
      amount: 13.99,
      flow: "expense",
      category: "Entertainment",
      accountId,
      importHash: "bankais:finapi:PA:111:50",
    });

    const bulk = await createBudgetTransactionsBulk(captain.id, {
      transactions: [
        {
          date: "2026-07-06",
          payee: "Netflix",
          amount: 13.99,
          flow: "expense",
          category: "Entertainment",
          accountId,
          importHash: "bankais:finapi:PA:222:50",
        },
      ],
    });
    expect(bulk.skipped).toBe(0);
    expect(bulk.created).toHaveLength(1);
  }, 30_000);

  it("skips a reconnect remint with a new PA and vendor tx id", async () => {
    const captain = await registerEphemeralCaptain("ais-remint-skip");
    userIds.push(captain.id);
    const accountId = await createBankCashAccount(
      captain.id,
      `vitest-ais-remint-${Date.now()}`,
    );

    await createBudgetTransaction(captain.id, {
      date: "2026-08-11",
      payee:
        "FINANZAMT MUSTER-STADT ERSTATT.00123456705 EST-VERANL. 24 EREF: 00123456705 EST-",
      amount: 1250.55,
      flow: "income",
      category: "Refunds",
      accountId,
      importHash: "bankais:finapi:PA:3000007:1800001003",
    });

    const bulk = await createBudgetTransactionsBulk(captain.id, {
      transactions: [
        {
          date: "2026-08-11",
          payee:
            "FINANZAMT MUSTER-STADT\nERSTATT.00123456705 EST-VERANL. 24 EREF: 00123456705 EST-",
          amount: 1250.55,
          flow: "income",
          category: "Refunds",
          accountId,
          importHash: "bankais:finapi:PA:3000013:1800001014",
        },
      ],
    });
    expect(bulk.skipped).toBe(1);
    expect(bulk.created).toHaveLength(0);
  }, 30_000);
});
