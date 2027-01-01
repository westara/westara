import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { evidenceBookingsByContractIds } from "@/lib/captain/contracts/contracts-bookings";
import {
  assertContractsBookEnabled,
  assertContractsModule,
} from "@/lib/captain/contracts/contracts-gate";
import { mapContractRows } from "@/lib/captain/contracts/contracts-map";
import {
  type ContractPriceChange,
  type ContractPriceChanges,
  contractPriceChanges,
} from "@/lib/captain/contracts/contracts-price-change-shared";
import type { HouseholdContractRow } from "@/lib/captain/contracts/contracts-shared";
import { budgetTransactions, householdContracts } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

const cents = (amount: number) => Math.round(Math.abs(amount) * 100);

/** Price changes in one book. `lock` holds the rows until the write is done. */
export async function readContractPriceChanges(
  db: CaptainDb,
  bookUserId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<ContractPriceChanges> {
  const query = db
    .select()
    .from(householdContracts)
    .where(
      and(
        eq(householdContracts.userId, bookUserId),
        inArray(householdContracts.status, ["active", "suggested"]),
      ),
    )
    .orderBy(householdContracts.id);
  const rows = await (lock ? query.for("update") : query);
  const evidence = await evidenceBookingsByContractIds(
    db,
    rows.map((row) => row.id),
  );
  return contractPriceChanges(await mapContractRows(rows, evidence));
}

/** Moves the suggestions' bookings to `contractId`, then drops the empty rows. */
async function mergeSuggestions(
  db: CaptainDb,
  bookUserId: string,
  contractId: string,
  suggestionIds: readonly string[],
): Promise<void> {
  if (suggestionIds.length === 0) return;
  await db
    .update(budgetTransactions)
    .set({ contractId, updatedAt: new Date() })
    .where(
      and(
        eq(budgetTransactions.userId, bookUserId),
        inArray(budgetTransactions.contractId, [...suggestionIds]),
      ),
    );
  await db
    .delete(householdContracts)
    .where(
      and(
        eq(householdContracts.userId, bookUserId),
        eq(householdContracts.status, "suggested"),
        inArray(householdContracts.id, [...suggestionIds]),
      ),
    );
}

/**
 * The contract takes a new amount. When that is the new price its bookings
 * already show, they join the contract. Call before the row is written.
 */
export async function takeOverNewPrice(
  db: CaptainDb,
  bookUserId: string,
  contractId: string,
  amount: number,
): Promise<void> {
  const changes = await readContractPriceChanges(db, bookUserId, {
    lock: true,
  });
  const change = changes.byContractId.get(contractId);
  if (!change || cents(change.to) !== cents(amount)) return;
  await mergeSuggestions(db, bookUserId, contractId, change.suggestionIds);
}

/** The change as the captain saw it. Anything else by now refuses. */
export type ContractPriceSeen = {
  amount: number;
  suggestionIds: readonly string[];
};

function sameChange(
  change: ContractPriceChange,
  seen: ContractPriceSeen,
): boolean {
  return (
    cents(change.to) === cents(seen.amount) &&
    [...change.suggestionIds].sort().join() ===
      [...new Set(seen.suggestionIds)].sort().join()
  );
}

/**
 * Not a new price after all: its bookings become one contract of their own,
 * also when they sat in two suggestions. The first contract stays as it is.
 */
export async function separateContractPrice(
  actorUserId: string,
  contractId: string,
  seen: ContractPriceSeen,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<HouseholdContractRow> {
  await assertContractsModule(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const bookUserId = assertLedgerWriteUserId(scope);
  await assertContractsBookEnabled(bookUserId);
  return withHouseholdLedgerWrite(scope, async (db) => {
    const changes = await readContractPriceChanges(db, bookUserId, {
      lock: true,
    });
    const change = changes.byContractId.get(contractId);
    // The newest spelling keeps matching the bank's next bookings.
    const ownId = change?.suggestionIds.at(-1);
    if (!change || !ownId || !sameChange(change, seen)) {
      throw new DomainError("INVALID_STATUS", { httpStatus: 409 });
    }
    await mergeSuggestions(
      db,
      bookUserId,
      ownId,
      change.suggestionIds.slice(0, -1),
    );
    const updated = await db
      .update(householdContracts)
      .set({
        status: "active",
        lastAmount: String(change.to),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(householdContracts.id, ownId),
          eq(householdContracts.userId, bookUserId),
        ),
      )
      .returning();
    const [mapped] = await mapContractRows(
      updated,
      await evidenceBookingsByContractIds(db, [ownId]),
    );
    if (!mapped) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    return mapped;
  });
}
