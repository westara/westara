/**
 * A bank account with bookings and no balance: the sum of its bookings is not
 * what is on the account, so no total may use it. Synthetic data only.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getAccountsSettings } from "@/lib/captain/accounts/accounts-settings-query";
import { loadHouseholdCashFlowDays } from "@/lib/captain/bridge/household-cash-history";
import { loadBookingCashFleet } from "@/lib/captain/fleet/booking-cash-fleet";
import { withOwnerDb, withUserDb } from "@/lib/db";
import { budgetTransactions, transactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  createEphemeralCaptainTracker,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());
const TODAY = "2026-12-22";

describe.skipIf(!hasDb)("a bank account without a balance", () => {
  const tenants = createEphemeralCaptainTracker();
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let userId = "";
  let seq = 0;

  /** Salary 1.000 on the 1st, rent 700 on the 3rd. */
  async function seed(name: string): Promise<string> {
    seq += 1;
    const accountId = await createBankCashAccount(
      userId,
      `vitest-missing-${seq}-${stamp}`,
      { name, nativeCurrency: "EUR" },
    );
    await withOwnerDb((db) =>
      db.insert(budgetTransactions).values([
        {
          userId,
          accountId,
          flow: "income",
          date: "2026-12-01",
          payee: "Vitest Gehalt",
          amount: "1000.00",
          category: "Salary",
        },
        {
          userId,
          accountId,
          flow: "expense",
          date: "2026-12-03",
          payee: "Vitest Miete",
          amount: "700.00",
          category: "Housing",
        },
      ]),
    );
    return accountId;
  }

  async function open(accountId: string, amount: string, date: string) {
    await withOwnerDb((db) =>
      db.insert(transactions).values({
        userId,
        accountId,
        transactionType: "opening_balance",
        symbol: "EUR",
        quantity: amount,
        price: "1",
        amount: String(Math.abs(Number(amount))),
        currency: "EUR",
        amountEur: String(Math.abs(Number(amount))),
        transactionDate: date,
      }),
    );
  }

  const fleetValue = (accountId: string) =>
    withUserDb(userId, (db) =>
      loadBookingCashFleet(db, [userId], new Set()),
    ).then(
      ({ rows }) =>
        rows.find((row) => row.accountId === accountId)?.marketValue ?? null,
    );
  const settingsRow = async (accountId: string) =>
    (await getAccountsSettings(userId)).find((row) => row.id === accountId);

  beforeAll(async () => {
    userId = (await tenants.register("missing-balance")).id;
  });
  afterAll(async () => {
    await tenants.cleanup();
  });

  it("is in no total until the balance is entered", async () => {
    const accountId = await seed("Vitest Girokonto");
    expect(await fleetValue(accountId)).toBeNull();
    expect(await settingsRow(accountId)).toMatchObject({
      totalValue: 0,
      cashValue: 0,
      nativeCashBalance: null,
      balanceMissing: { bookingCount: 2, lastBookingDate: "2026-12-03" },
    });
    expect(
      await loadHouseholdCashFlowDays(userId, { kind: "all" }, TODAY),
    ).toEqual([]);

    await open(accountId, "2500", "2026-12-02");
    // 2.500 on the 2nd already holds the salary; only the rent follows.
    expect(await fleetValue(accountId)).toBe(1800);
    const known = await settingsRow(accountId);
    expect(known).toMatchObject({
      totalValue: 1800,
      nativeCashBalance: 1800,
      balanceAsOf: "2026-12-03",
    });
    expect(known?.balanceMissing ?? null).toBeNull();
    expect(
      await loadHouseholdCashFlowDays(userId, { kind: "all" }, TODAY),
    ).toHaveLength(2);
  });

  it("0 and an overdraft are balances", async () => {
    const empty = await seed("Vitest Leer");
    await open(empty, "0", "2026-12-22");
    expect((await settingsRow(empty))?.balanceMissing ?? null).toBeNull();

    const overdraft = await seed("Vitest Dispo");
    await open(overdraft, "-312.40", "2026-12-22");
    expect(await fleetValue(overdraft)).toBe(-312.4);
  });

  it("cash on hand starts empty and keeps its bookings total", async () => {
    const accountId = await seed("Bargeld");
    expect(await fleetValue(accountId)).toBe(300);
    expect(await settingsRow(accountId)).toMatchObject({ totalValue: 300 });
  });
});
