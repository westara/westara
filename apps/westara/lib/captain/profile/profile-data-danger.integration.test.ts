import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import {
  type CaptainAccountDeleteError,
  deleteCaptainAccount,
} from "@/lib/captain/profile/account-delete";
import {
  clearCaptainBudgetData,
  clearCaptainPortfolioData,
  type DataClearError,
} from "@/lib/captain/profile/data-reset";
import { withOwnerDb, withUserDb } from "@/lib/db";
import {
  budgetEntries,
  budgetTransactions,
  holdings,
  householdMembers,
  households,
  transactions,
  users,
} from "@/lib/db/schema";
import { ensurePersonalHousehold } from "@/lib/entitlements/household";
import {
  deleteHousehold,
  type HouseholdMemberError,
} from "@/lib/household/member-actions";
import {
  createBankCashAccount,
  createBtcWalletAccount,
  deleteTestUser,
  registerEphemeralCaptain,
  VITEST_TEST_PASSWORD,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("profile data danger (integration)", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      try {
        await deleteTestUser(userId);
      } catch {
        // already deleted by account wipe tests
      }
    }
  });

  it("blocks solo household disband", async () => {
    const captain = await registerEphemeralCaptain("danger-solo-disband");
    userIds.push(captain.id);
    const household = await ensurePersonalHousehold(
      captain.id,
      "Solo Shell Household",
    );

    await expect(
      deleteHousehold({
        actorUserId: captain.id,
        householdId: household.id,
        confirmName: household.name,
      }),
    ).rejects.toMatchObject({
      name: "HouseholdMemberError",
      code: "DISBAND_NOT_ALLOWED",
    } satisfies Partial<HouseholdMemberError>);

    const [stillThere] = await withOwnerDb(async (db) =>
      db
        .select({ id: households.id })
        .from(households)
        .where(eq(households.id, household.id))
        .limit(1),
    );
    expect(stillThere?.id).toBe(household.id);
  });

  it("clears budget rows for the owner", async () => {
    const captain = await registerEphemeralCaptain("danger-clear-budget");
    userIds.push(captain.id);
    await ensurePersonalHousehold(captain.id, "Budget Clear HH");

    await withUserDb(captain.id, async (db) => {
      await db.insert(budgetEntries).values({
        userId: captain.id,
        year: 2026,
        month: 3,
        category: "groceries",
        entryKind: "variable",
        flow: "expense",
        recurrence: "",
        planned: "100",
        actual: "0",
      });
      await db.insert(budgetTransactions).values({
        userId: captain.id,
        date: "2026-03-01",
        payee: "Shop",
        amount: "12.50",
        flow: "expense",
        category: "groceries",
      });
    });

    const result = await clearCaptainBudgetData(captain.id);
    expect(result.budgetEntries).toBeGreaterThanOrEqual(1);
    expect(result.budgetTransactions).toBeGreaterThanOrEqual(1);

    const remaining = await withUserDb(captain.id, async (db) => {
      const [e] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(budgetEntries)
        .where(eq(budgetEntries.userId, captain.id));
      const [t] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(budgetTransactions)
        .where(eq(budgetTransactions.userId, captain.id));
      return { entries: e?.n ?? 0, txs: t?.n ?? 0 };
    });
    expect(remaining.entries).toBe(0);
    expect(remaining.txs).toBe(0);
  });

  it("clears portfolio transactions and holdings", async () => {
    const captain = await registerEphemeralCaptain("danger-clear-port");
    userIds.push(captain.id);
    await ensurePersonalHousehold(captain.id, "Portfolio Clear HH");
    const accountId = await createBankCashAccount(
      captain.id,
      `danger-port-${Date.now()}`,
    );

    await withUserDb(captain.id, async (db) => {
      await db.insert(transactions).values({
        userId: captain.id,
        accountId,
        symbol: "VWCE",
        transactionType: "buy",
        quantity: "1",
        price: "100",
        amount: "100",
        amountEur: "100",
        currency: "EUR",
        transactionDate: "2026-01-15",
      });
      await db.insert(holdings).values({
        userId: captain.id,
        accountId,
        symbol: "VWCE",
        quantity: "1",
        avgCost: "100",
        costBasis: "100",
        assetClass: "etf",
        currency: "EUR",
      });
    });

    // Also ensure BTC wallet shell can be wiped without error
    await createBtcWalletAccount(captain.id, `danger-btc-${Date.now()}`);

    const result = await clearCaptainPortfolioData(captain.id);
    expect(result.transactions).toBeGreaterThanOrEqual(1);
    expect(result.holdings).toBeGreaterThanOrEqual(1);

    const remaining = await withUserDb(captain.id, async (db) => {
      const [t] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(transactions)
        .where(eq(transactions.userId, captain.id));
      const [h] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(holdings)
        .where(eq(holdings.userId, captain.id));
      return { txs: t?.n ?? 0, holdings: h?.n ?? 0 };
    });
    expect(remaining.txs).toBe(0);
    expect(remaining.holdings).toBe(0);
  });

  it("blocks invited members from clearing owner-scoped data", async () => {
    const owner = await registerEphemeralCaptain("danger-owner-clear");
    const invitee = await registerEphemeralCaptain("danger-invitee-clear");
    userIds.push(owner.id, invitee.id);

    const household = await ensurePersonalHousehold(
      owner.id,
      "Shared Clear HH",
    );
    await withOwnerDb(async (db) => {
      await db.insert(householdMembers).values({
        householdId: household.id,
        userId: invitee.id,
        role: "member",
      });
    });
    // Invitee needs membership as primary for data scope — ensure they do not
    // own another preferred household that steals data scope away.
    // getHouseholdForDataScope prefers most recently joined invited HH.

    await expect(clearCaptainBudgetData(invitee.id)).rejects.toMatchObject({
      name: "DataClearError",
      code: "NOT_DATA_OWNER",
    } satisfies Partial<DataClearError>);

    await expect(clearCaptainPortfolioData(invitee.id)).rejects.toMatchObject({
      name: "DataClearError",
      code: "NOT_DATA_OWNER",
    } satisfies Partial<DataClearError>);
  });

  it("deletes captain account with password confirmation", async () => {
    const captain = await registerEphemeralCaptain("danger-acct-del");
    userIds.push(captain.id);
    await ensurePersonalHousehold(captain.id, "Account Delete HH");

    const result = await deleteCaptainAccount({
      userId: captain.id,
      confirmEmail: captain.email,
      confirmPhrase: "DELETE",
      currentPassword: VITEST_TEST_PASSWORD,
    });
    expect(result.householdsDeleted).toBeGreaterThanOrEqual(1);
    expect(result.redirectTo).toBe("/login");

    const [gone] = await withOwnerDb(async (db) =>
      db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, captain.id))
        .limit(1),
    );
    expect(gone).toBeUndefined();
  });

  it("rejects account delete with wrong password", async () => {
    const captain = await registerEphemeralCaptain("danger-acct-pw");
    userIds.push(captain.id);
    await ensurePersonalHousehold(captain.id, "Password Gate HH");

    await expect(
      deleteCaptainAccount({
        userId: captain.id,
        confirmEmail: captain.email,
        confirmPhrase: "DELETE",
        currentPassword: "wrong-password-99",
      }),
    ).rejects.toMatchObject({
      name: "CaptainAccountDeleteError",
      code: "CONFIRM_PASSWORD",
    } satisfies Partial<CaptainAccountDeleteError>);

    const [still] = await withOwnerDb(async (db) =>
      db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, captain.id))
        .limit(1),
    );
    expect(still?.id).toBe(captain.id);
  });
});
