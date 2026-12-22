import { afterAll, describe, expect, it } from "vitest";

import {
  createBudgetTransaction,
  getBudgetTransactions,
  updateBudgetTransaction,
} from "@/lib/captain/budget/budget-transactions";
import { withOwnerDb } from "@/lib/db";
import { householdMembers } from "@/lib/db/schema";
import { ensurePersonalHousehold } from "@/lib/entitlements/household";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

describe.skipIf(!hasDb)("household ledger union (actuals)", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) {
      await deleteTestUser(userId);
    }
  });

  it("unions All, keeps Me private, and blocks member writes on the owner's row", async () => {
    const owner = await registerEphemeralCaptain("hh-ledger-owner");
    const member = await registerEphemeralCaptain("hh-ledger-member");
    const admin = await registerEphemeralCaptain("hh-ledger-admin");
    userIds.push(owner.id, member.id, admin.id);

    const household = await ensurePersonalHousehold(
      owner.id,
      "Vitest Ledger HH",
    );
    await withOwnerDb(async (db) => {
      await db.insert(householdMembers).values([
        { householdId: household.id, userId: member.id, role: "member" },
        { householdId: household.id, userId: admin.id, role: "admin" },
      ]);
    });

    const ownerAccount = await createBankCashAccount(
      owner.id,
      `vitest-ledger-owner-${Date.now()}`,
    );
    const memberAccount = await createBankCashAccount(
      member.id,
      `vitest-ledger-member-${Date.now()}`,
    );

    const ownerTx = await createBudgetTransaction(owner.id, {
      date: "2026-03-04",
      payee: "Owner bakery",
      amount: 12,
      category: "Groceries",
      flow: "expense",
      accountId: ownerAccount,
    });
    await createBudgetTransaction(member.id, {
      date: "2026-03-05",
      payee: "Member cafe",
      amount: 8,
      category: "Groceries",
      flow: "expense",
      accountId: memberAccount,
    });

    const ownerAll = await getBudgetTransactions(
      owner.id,
      { year: 2026, month: 3 },
      { kind: "all" },
    );
    const payees = ownerAll.map((row) => row.payee).sort();
    expect(payees).toEqual(["Member cafe", "Owner bakery"]);

    const ownerMe = await getBudgetTransactions(
      owner.id,
      { year: 2026, month: 3 },
      { kind: "me" },
    );
    expect(ownerMe.map((row) => row.payee)).toEqual(["Owner bakery"]);

    const memberPerson = await getBudgetTransactions(
      owner.id,
      { year: 2026, month: 3 },
      { kind: "person", userId: member.id },
    );
    expect(memberPerson.map((row) => row.payee)).toEqual(["Member cafe"]);

    await expect(
      updateBudgetTransaction(
        member.id,
        ownerTx.id,
        { notes: "nope" },
        { kind: "all" },
      ),
    ).rejects.toBeInstanceOf(HouseholdWriteAccessError);

    const adminPatched = await updateBudgetTransaction(
      admin.id,
      ownerTx.id,
      { notes: "admin edit" },
      { kind: "person", userId: owner.id },
    );
    expect(adminPatched?.notes).toBe("admin edit");
  }, 45_000);
});
