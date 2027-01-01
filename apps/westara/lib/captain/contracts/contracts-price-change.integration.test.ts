import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { createBudgetTransaction } from "@/lib/captain/budget/budget-transactions";
import {
  listHouseholdContracts,
  reconcileHouseholdContractEvidence,
} from "@/lib/captain/contracts/contracts";
import { patchHouseholdContract } from "@/lib/captain/contracts/contracts-persist";
import { separateContractPrice } from "@/lib/captain/contracts/contracts-price-change";
import { contractPriceChanges } from "@/lib/captain/contracts/contracts-price-change-shared";
import { contractRhythmFlag } from "@/lib/captain/contracts/contracts-rhythm-shared";
import { runContractPatternScan } from "@/lib/captain/contracts/contracts-scan";
import { loadContractSuggestions } from "@/lib/captain/contracts/contracts-suggestions";
import { withOwnerDb } from "@/lib/db";
import { budgetTransactions } from "@/lib/db/domain-schema";
import {
  createBankCashAccount,
  deleteTestUser,
  registerEphemeralCaptain,
} from "@/test/db/integration-helpers";

const hasDb = Boolean(process.env.DATABASE_URL?.trim());

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!hasDb)("a new price from the same payee", () => {
  const userIds: string[] = [];

  afterAll(async () => {
    for (const userId of userIds) await deleteTestUser(userId);
  });

  /** €500 confirmed, then €450 under two spellings of the payee. */
  async function schoolFees(label: string) {
    const { id: userId } = await registerEphemeralCaptain(label);
    userIds.push(userId);
    const accountId = await createBankCashAccount(userId, `vitest-${label}`);
    const charge = (day: number, amount: number, payee: string) =>
      createBudgetTransaction(userId, {
        date: daysAgo(day),
        payee,
        amount,
        category: "Childcare & School",
        flow: "expense",
        accountId,
      });
    for (const day of [310, 280, 250, 220]) {
      await charge(day, 500, "Vitest Schule Gm");
    }
    await runContractPatternScan(userId);
    const [school] = await listHouseholdContracts(userId);
    await patchHouseholdContract(userId, school.id, { status: "active" });
    for (const day of [160, 130, 100]) {
      await charge(day, 450, "Vitest Schule GmbH");
    }
    for (const day of [70, 40, 10]) await charge(day, 450, "Vitest Schule Gm");
    const scan = await runContractPatternScan(userId);
    const rows = await listHouseholdContracts(userId);
    const change = contractPriceChanges(rows).byContractId.get(school.id);
    if (!change) throw new Error("no price change");
    return { userId, school, scan, rows, change };
  }

  const linked = async (userId: string) => {
    const rows = await withOwnerDb((db) =>
      db
        .select({ contractId: budgetTransactions.contractId })
        .from(budgetTransactions)
        .where(eq(budgetTransactions.userId, userId)),
    );
    const counts: Record<string, number> = {};
    for (const row of rows) {
      const key = row.contractId ?? "none";
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return counts;
  };

  it("is not asked about as a contract, and joins on update", async () => {
    const { userId, school, scan, rows, change } =
      await schoolFees("price-update");
    expect(rows.filter((row) => row.status === "suggested")).toHaveLength(2);
    expect(change).toMatchObject({ from: 500, to: 450, direction: "lower" });
    expect(scan.summary.waiting).toBe(0);
    expect(
      (await loadContractSuggestions(userId, { kind: "me" }))?.rows,
    ).toEqual([]);

    // Another amount leaves the change open.
    await patchHouseholdContract(userId, school.id, { lastAmount: 510 });
    expect(await listHouseholdContracts(userId)).toHaveLength(3);

    await patchHouseholdContract(userId, school.id, { lastAmount: 450 });
    const after = await listHouseholdContracts(userId);
    expect(after).toMatchObject([
      { id: school.id, status: "active", lastAmount: 450 },
    ]);
    expect(await linked(userId)).toEqual({ [school.id]: 10 });
    expect(contractPriceChanges(after).byContractId.size).toBe(0);
    // Nothing comes back with the next scan.
    expect((await runContractPatternScan(userId)).rows).toEqual([]);
  });

  it("becomes one contract of its own on request", async () => {
    const { userId, school, change } = await schoolFees("price-separate");
    const stale = { amount: 449, suggestionIds: change.suggestionIds };
    await expect(
      separateContractPrice(userId, school.id, stale),
    ).rejects.toMatchObject({ httpStatus: 409 });
    expect(await listHouseholdContracts(userId)).toHaveLength(3);

    const seen = { amount: change.to, suggestionIds: change.suggestionIds };
    const own = await separateContractPrice(userId, school.id, seen);
    expect(own).toMatchObject({ status: "active", lastAmount: 450 });
    expect(await linked(userId)).toEqual({ [school.id]: 4, [own.id]: 6 });
    const after = await listHouseholdContracts(userId);
    expect(after.map((row) => [row.status, row.lastAmount]).sort()).toEqual([
      ["active", 450],
      ["active", 500],
    ]);
    // A second press finds the change answered.
    await expect(
      separateContractPrice(userId, school.id, seen),
    ).rejects.toMatchObject({ httpStatus: 409 });
  });

  it("knows how far the account of the last debit is booked", async () => {
    const { userId, school } = await schoolFees("price-booked");
    // Newer, but on another account: it says nothing about this one.
    await createBudgetTransaction(userId, {
      date: daysAgo(1),
      payee: "Vitest Other",
      amount: 5,
      category: "Groceries",
      flow: "expense",
      accountId: await createBankCashAccount(userId, "vitest-other"),
    });
    const row = (await listHouseholdContracts(userId)).find(
      (item) => item.id === school.id,
    );
    expect(row?.accountBookedUntil).toBe(daysAgo(10));
  });

  it("does not take a booking dated ahead for newer bookings", async () => {
    const { id: userId } = await registerEphemeralCaptain("booked-ahead");
    userIds.push(userId);
    const accountId = await createBankCashAccount(userId, "vitest-ahead");
    const charge = (day: number, payee: string, amount: number) =>
      createBudgetTransaction(userId, {
        date: daysAgo(day),
        payee,
        amount,
        category: "Subscriptions",
        flow: "expense",
        accountId,
      });
    for (const day of [190, 160, 130, 100]) {
      await charge(day, "Vitest Gym", 20);
    }
    await runContractPatternScan(userId);
    const [gym] = await listHouseholdContracts(userId);
    await patchHouseholdContract(userId, gym.id, { status: "active" });
    // The last import ended there; one booking is entered for next month.
    await charge(-30, "Vitest Deposit", 300);
    const read = async () => {
      const [row] = await listHouseholdContracts(userId);
      return {
        until: row.accountBookedUntil,
        flag: contractRhythmFlag(row, daysAgo(0))?.kind,
      };
    };
    expect(await read()).toEqual({ until: daysAgo(100), flag: undefined });
    // A booking of today does show that the debit is missing.
    await charge(0, "Vitest Bakery", 7);
    expect(await read()).toEqual({ until: daysAgo(0), flag: "missing" });
  });

  it("finds later debits of the payee that no contract holds", async () => {
    const { id: userId } = await registerEphemeralCaptain("later-debits");
    userIds.push(userId);
    const accountId = await createBankCashAccount(userId, "vitest-later");
    const charge = (day: number, amount: number, payee: string) =>
      createBudgetTransaction(userId, {
        date: daysAgo(day),
        payee,
        amount,
        category: "Subscriptions",
        flow: "expense",
        accountId,
      });
    for (const day of [190, 160, 130, 100]) {
      await charge(day, 20, "Vitest Hosting");
    }
    await runContractPatternScan(userId);
    const [hosting] = await listHouseholdContracts(userId);
    await patchHouseholdContract(userId, hosting.id, { status: "active" });
    await charge(1, 7, "Vitest Bakery");
    const read = async () => {
      const [row] = await listHouseholdContracts(userId);
      return {
        later: row.laterPayeeDebitIso,
        flag: contractRhythmFlag(row, daysAgo(0))?.kind,
      };
    };
    expect(await read()).toEqual({ later: null, flag: "missing" });
    // Usage-based: far outside the amount band, so it never gets linked.
    await charge(8, 61, "Vitest Hosting");
    expect(await read()).toEqual({ later: daysAgo(8), flag: undefined });
  });

  it("links debits only the rhythm can place, and only once", async () => {
    const { id: userId } = await registerEphemeralCaptain("rhythm-links");
    userIds.push(userId);
    const accountId = await createBankCashAccount(userId, "vitest-rhythm");
    const charge = (day: number, payee: string, amount: number) =>
      createBudgetTransaction(userId, {
        date: daysAgo(day),
        payee,
        amount,
        category: "Subscriptions",
        flow: "expense",
        accountId,
      });
    for (const day of [215, 185, 154, 124]) {
      await charge(day, "Vitest Tram Gm", 33.8);
    }
    await runContractPatternScan(userId);
    const [tram] = await listHouseholdContracts(userId);
    await patchHouseholdContract(userId, tram.id, { status: "active" });
    // The bank spells it out now; the second ticket is not the contract's.
    for (const day of [93, 63]) await charge(day, "Vitest Tram GmbH", 33.8);
    await charge(78, "Vitest Tram GmbH", 60);
    const dates = async () => {
      await reconcileHouseholdContractEvidence(userId);
      const rows = await listHouseholdContracts(userId);
      return rows
        .find((row) => row.id === tram.id)
        ?.evidenceBookings.map((booking) => booking.date);
    };
    const expected = [63, 93, 124, 154, 185, 215].map(daysAgo);
    expect(await dates()).toEqual(expected);
    expect(await dates()).toEqual(expected);
  });

  it("never touches another captain's book", async () => {
    const { userId, school, change } = await schoolFees("price-owner");
    const { id: stranger } = await registerEphemeralCaptain("price-stranger");
    userIds.push(stranger);
    await expect(
      separateContractPrice(stranger, school.id, {
        amount: change.to,
        suggestionIds: change.suggestionIds,
      }),
    ).rejects.toMatchObject({ httpStatus: 409 });
    await expect(
      patchHouseholdContract(stranger, school.id, { lastAmount: 450 }),
    ).rejects.toMatchObject({ httpStatus: 404 });
    expect(await listHouseholdContracts(userId)).toHaveLength(3);
  });
});
