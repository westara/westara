import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { accountTypeFeedsActuals } from "@/lib/captain/accounts/logbook-defaults-shared";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import { hasBudgetTransactionAccountId } from "@/lib/captain/budget/budget-transaction-account-shared";
import { accounts, budgetTransactions } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

/**
 * Re-home Actuals lines onto one live cash/`other` account.
 * Skips rows the actor cannot write or that belong to a different owner
 * than the target account (household All view).
 */
export async function assignBudgetTransactionsToAccount(
  actorUserId: string,
  ids: string[],
  accountId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<number> {
  if (ids.length === 0) return 0;
  if (!hasBudgetTransactionAccountId(accountId)) {
    throw new DomainError("ACCOUNT_REQUIRED");
  }
  const targetId = accountId.trim();
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return 0;

  const assignedCount = await withHouseholdLedgerWrite(scope, async (db) => {
    const [account] = await db
      .select({
        id: accounts.id,
        userId: accounts.userId,
        accountType: accounts.accountType,
      })
      .from(accounts)
      .where(
        and(
          eq(accounts.id, targetId),
          ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    if (!account || !accountTypeFeedsActuals(account.accountType)) {
      throw new DomainError("ACCOUNT_NOT_FOUND", { httpStatus: 404 });
    }

    const candidates = await db
      .select({
        id: budgetTransactions.id,
        userId: budgetTransactions.userId,
      })
      .from(budgetTransactions)
      .where(
        and(
          ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
          inArray(budgetTransactions.id, ids),
        ),
      );
    const rows = candidates.filter(
      (row) =>
        row.userId === account.userId &&
        canWriteHouseholdLedgerRow({
          actorUserId: scope.actorUserId,
          actorRole: scope.role,
          rowUserId: row.userId,
          filter: scope.filter,
        }),
    );
    if (rows.length === 0) return 0;

    await db
      .update(budgetTransactions)
      .set({ accountId: account.id, updatedAt: new Date() })
      .where(
        and(
          eq(budgetTransactions.userId, account.userId),
          inArray(
            budgetTransactions.id,
            rows.map((row) => row.id),
          ),
        ),
      );
    return rows.length;
  });

  if (assignedCount > 0) {
    await recordStaffDomainMutation({
      actorUserId,
      action: "data.budget_tx.bulk_update",
      entityType: "budget_transaction",
      metadata: {
        assignedCount,
        accountId: targetId,
        source: "budget_orphans_assign",
        dataUserId: scope.writeUserId,
      },
    });
  }
  return assignedCount;
}
