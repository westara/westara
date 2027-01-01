/**
 * The bank booking behind an `atm:` deposit in the Portemonnaie: does it still
 * back the deposit, and does the deposit match what the booking says now.
 */

import "server-only";

import { and, eq } from "drizzle-orm";
import { recordOpsEvent } from "@/lib/captain/audit/ops-audit";
import { depositOutlivedBooking } from "@/lib/captain/budget/budget-cash-ledger-shared";
import { assertCashWalletWriteAllowed } from "@/lib/captain/budget/budget-cash-wallet";
import { syncCashWithdrawalTinBalance } from "@/lib/captain/budget/budget-cash-withdrawal";
import {
  cashWithdrawalLogbookExternalRef,
  withdrawalBookingId,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";
import { revealBudgetTransactionRows } from "@/lib/captain/crypto/household-envelope";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import type { CaptainDb } from "@/lib/db";
import { budgetTransactions, transactions } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";

/** True when nothing books this deposit any more, so it may be removed. */
export async function withdrawalDepositOutlivedBooking(
  db: CaptainDb,
  userId: string,
  externalRef: string | null | undefined,
): Promise<boolean> {
  const id = withdrawalBookingId(externalRef);
  if (!id) return false;
  const [booking] = await db
    .select({
      category: budgetTransactions.category,
      splitRole: budgetTransactions.splitRole,
    })
    .from(budgetTransactions)
    .where(
      and(eq(budgetTransactions.id, id), eq(budgetTransactions.userId, userId)),
    )
    .limit(1);
  return depositOutlivedBooking(booking ?? null);
}

/**
 * After an undone or repeated rule: a withdrawal that is a transfer again gets
 * its deposit back, any other category takes it out. The amount comes from the
 * booking, never from the caller. Doing it twice changes nothing.
 */
export async function syncWithdrawalDepositToBooking(
  actorUserId: string,
  budgetTransactionId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<void> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const owner = await withHouseholdLedgerWrite(scope, async (db) => {
    const [booking] = await db
      .select()
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.id, budgetTransactionId),
          ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
        ),
      )
      .limit(1)
      .for("update");
    // The parts of a split booking say how much is left. They sync themselves.
    if (!booking || booking.splitRole) return null;
    if (
      !canWriteHouseholdLedgerRow({
        actorUserId: scope.actorUserId,
        actorRole: scope.role,
        rowUserId: booking.userId,
        filter: scope.filter,
      })
    ) {
      throw new HouseholdWriteAccessError();
    }
    const [deposit] = await db
      .select({ accountId: transactions.accountId })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, booking.userId),
          eq(
            transactions.externalRef,
            cashWithdrawalLogbookExternalRef(booking.id),
          ),
        ),
      )
      .limit(1);
    await assertCashWalletWriteAllowed(db, {
      actorUserId: scope.actorUserId,
      personFilter,
      memberUserIds: scope.memberUserIds,
      accountId: deposit?.accountId,
    });
    const [text] = await revealBudgetTransactionRows([booking]);
    const amount = Number(booking.amount);
    await syncCashWithdrawalTinBalance(
      db,
      booking.userId,
      {
        id: booking.id,
        amount,
        date: String(booking.date),
        payee: text?.payee ?? null,
        bankPayee: text?.bankPayee ?? null,
        accountId: booking.accountId,
      },
      booking.flow === "expense" &&
        isBudgetAccountTransferCategory(booking.category)
        ? amount
        : 0,
    );
    return booking.userId;
  });
  if (!owner) return;
  await recordOpsEvent({
    action: "logbook.update",
    userId: scope.actorUserId,
    entityType: "transaction",
    entityId: budgetTransactionId,
    metadata: { surface: "cash", source: "rule_undo", dataUserId: owner },
  });
  await revalidateFleetBridgeCachesForActorAndOwner(scope.actorUserId, owner);
}
