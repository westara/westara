import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { createBudgetTransaction } from "@/lib/captain/budget/budget-transactions";
import {
  confirmSuggestedContracts,
  patchHouseholdContract,
} from "@/lib/captain/contracts/contracts-persist";
import { runContractPatternScan } from "@/lib/captain/contracts/contracts-scan";
import { loadContractSuggestions } from "@/lib/captain/contracts/contracts-suggestions";
import { withOwnerDb } from "@/lib/db";
import { budgetTransactions, householdContracts } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!hasDb)("suggestions after an import", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) await deleteTestUser(userId);
  });

  async function captainWith(label: string, days: number[], payees: string[]) {
    const { id: userId } = await registerEphemeralCaptain(label);
    userIds.push(userId);
    const accountId = await createBankCashAccount(
      userId,
      `vitest-${label}-${Date.now()}`,
    );
    for (const [index, payee] of payees.entries()) {
      for (const day of days) {
        await createBudgetTransaction(userId, {
          date: daysAgo(day),
          payee,
          amount: 10 + index * 10,
          category: "Subscriptions",
          flow: "expense",
          accountId,
        });
      }
    }
    return userId;
  }

  const statuses = (userId: string) =>
    withOwnerDb((db) =>
      db
        .select({
          id: householdContracts.id,
          status: householdContracts.status,
        })
        .from(householdContracts)
        .where(eq(householdContracts.userId, userId)),
    );

  it("finds each contract once and confirms all or none", async () => {
    const userId = await captainWith(
      "contracts-confirm",
      [100, 70, 40, 10],
      ["Vitest Stream", "Vitest Gym", "Vitest News"],
    );
    // Two scans at once (two tabs, or an import beside „Neu suchen“).
    const scans = await Promise.all([
      runContractPatternScan(userId),
      runContractPatternScan(userId),
    ]);
    expect(scans.map((scan) => scan.summary)).toContainEqual({
      waiting: 3,
      tooShort: null,
    });
    const shown = await loadContractSuggestions(userId, { kind: "me" });
    expect(shown?.ownerId).toBe(userId);
    expect(shown?.rows).toHaveLength(3);
    const ids = (shown?.rows ?? []).map((row) => row.id);

    await patchHouseholdContract(userId, ids[2], { status: "rejected" });
    await expect(confirmSuggestedContracts(userId, ids)).rejects.toMatchObject({
      httpStatus: 409,
    });
    expect((await statuses(userId)).map((row) => row.status).sort()).toEqual([
      "rejected",
      "suggested",
      "suggested",
    ]);

    // A retry after a lost answer is a yes, not an error.
    const kept = ids.slice(0, 2);
    for (let round = 0; round < 2; round += 1) {
      expect(await confirmSuggestedContracts(userId, kept)).toEqual({
        confirmed: 2,
      });
    }
    expect((await statuses(userId)).map((row) => row.status).sort()).toEqual([
      "active",
      "active",
      "rejected",
    ]);
    expect(await loadContractSuggestions(userId, { kind: "me" })).toMatchObject(
      { rows: [], tooShort: null },
    );
  });

  it("never confirms in another captain's book", async () => {
    const owner = await captainWith(
      "contracts-owner",
      [100, 70, 40, 10],
      ["Vitest Stream"],
    );
    const stranger = await captainWith("contracts-stranger", [], []);
    await runContractPatternScan(owner);
    const [row] = await statuses(owner);
    await expect(
      confirmSuggestedContracts(stranger, [row.id]),
    ).rejects.toMatchObject({ httpStatus: 404 });
    expect((await statuses(owner))[0].status).toBe("suggested");
  });

  it("names the days of a short bank file, and stays quiet by hand", async () => {
    const userId = await captainWith("contracts-short", [40, 10], ["Vitest"]);
    expect((await runContractPatternScan(userId)).summary).toEqual({
      waiting: 0,
      tooShort: null,
    });
    await withOwnerDb((db) =>
      db
        .update(budgetTransactions)
        .set({ importHash: sql`${budgetTransactions.id}::text` })
        .where(eq(budgetTransactions.userId, userId)),
    );
    const tooShort = { from: daysAgo(40), to: daysAgo(10) };
    expect((await runContractPatternScan(userId)).summary).toEqual({
      waiting: 0,
      tooShort,
    });
    expect(await loadContractSuggestions(userId, { kind: "me" })).toEqual({
      ownerId: userId,
      rows: [],
      tooShort,
    });
  });
});
