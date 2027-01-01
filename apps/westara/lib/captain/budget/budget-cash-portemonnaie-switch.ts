/**
 * Move the flagged EUR tin onto another manual cash account.
 * Bookings stay. Giro links follow the new tin from today.
 */

import "server-only";

import { and, eq, sql } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { linkedAccountIds } from "@/lib/captain/budget/budget-cash-linked-accounts";
import { refreshWalletHoldingWithDb } from "@/lib/captain/budget/budget-cash-wallet-holdings";
import { berlinCashToday } from "@/lib/captain/budget/budget-cash-wallet-shared";
import { retargetCashLinksToTin } from "@/lib/captain/budget/budget-cash-withdrawal";
import { isEligibleCashTinAccount } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { accounts } from "@/lib/db/domain-schema";
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

/**
 * Move the flagged tin onto another manual EUR cash account.
 * Bookings and the ATM rule stay. Giro links follow the new tin from today.
 * Already the tin: no write, and apply-from is not moved.
 */
export async function switchCashPortemonnaie(
  actorUserId: string,
  accountId: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<void> {
  const ledger = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(ledger);
  const today = berlinCashToday();
  await withHouseholdLedgerWrite(ledger, async (db) => {
    const [row] = await db
      .select({
        id: accounts.id,
        userId: accounts.userId,
        name: accounts.name,
        accountType: accounts.accountType,
        isActive: accounts.isActive,
        connectionStatus: accounts.connectionStatus,
        nativeCurrency: accounts.nativeCurrency,
        isPortemonnaie: accounts.isPortemonnaie,
      })
      .from(accounts)
      .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)))
      .limit(1);
    if (!row) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    const linked = await linkedAccountIds(db, userId, [row.id]);
    if (
      !isEligibleCashTinAccount({ ...row, hasBankLink: linked.has(row.id) })
    ) {
      throw new DomainError("PORTEMONNAIE_NOT_CASH", { httpStatus: 409 });
    }
    if (row.isPortemonnaie) return;
    const previous = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, userId),
          eq(accounts.isPortemonnaie, true),
          sql`upper(coalesce(${accounts.nativeCurrency}, 'EUR')) = 'EUR'`,
        ),
      );
    await db
      .update(accounts)
      .set({ isPortemonnaie: false })
      .where(
        and(
          eq(accounts.userId, userId),
          eq(accounts.isPortemonnaie, true),
          sql`upper(coalesce(${accounts.nativeCurrency}, 'EUR')) = 'EUR'`,
        ),
      );
    await db
      .update(accounts)
      .set({ isPortemonnaie: true, savingsAccount: false })
      .where(and(eq(accounts.id, row.id), eq(accounts.userId, userId)));
    await retargetCashLinksToTin(db, userId, row.id, today);
    await refreshWalletHoldingWithDb(db, userId, row.id);
    for (const prev of previous) {
      if (prev.id === row.id) continue;
      await refreshWalletHoldingWithDb(db, userId, prev.id);
    }
  });
}
