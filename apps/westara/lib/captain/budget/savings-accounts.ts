import "server-only";

import { storedAccountIbanLast4 } from "@/lib/captain/accounts/account-iban-shared";
import { bankImportAccountProductKind } from "@/lib/captain/budget/budget-import-label-shared";
import type { BudgetReconcileAccountHints } from "@/lib/captain/budget/budget-reconcile-shared";
import type { SavingsAccountRef } from "@/lib/captain/budget/savings-shared";
import { accounts } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";
import { logger } from "@/lib/logger";

/** Every household account, including inactive, so old Sparkonto transfers still count. */
export async function listSavingsAccountRefs(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<SavingsAccountRef[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  return withHouseholdLedgerDb(scope, (db) =>
    db
      .select({
        id: accounts.id,
        name: accounts.name,
        accountType: accounts.accountType,
        savingsAccount: accounts.savingsAccount,
        statementBook: accounts.statementBook,
      })
      .from(accounts)
      .where(ledgerUserIdPredicate(accounts.userId, scope.filterUserIds)),
  );
}

/**
 * Reconcile badge hints per household account: last-4 tail (S3-16; stored
 * last-4, else a legacy plaintext IBAN tail, never a sealed value's tail) and card/Giro kind
 * (S2-8). Only tails and kinds leave the server, never the IBAN. A failed
 * read returns null so the page still renders with the stricter badge
 * (#396 S3-4).
 */
export async function listAccountReconcileHints(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BudgetReconcileAccountHints | null> {
  try {
    const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
    if (scope.filterUserIds.length === 0) {
      return { ibanLast4ById: {}, productKindById: {} };
    }
    const listed = await withHouseholdLedgerDb(scope, (db) =>
      db
        .select({
          id: accounts.id,
          name: accounts.name,
          accountType: accounts.accountType,
          ibanLast4: accounts.ibanLast4,
          iban: accounts.iban,
        })
        .from(accounts)
        .where(ledgerUserIdPredicate(accounts.userId, scope.filterUserIds)),
    );
    return {
      ibanLast4ById: Object.fromEntries(
        listed.map((row) => [row.id, storedAccountIbanLast4(row)]),
      ),
      productKindById: Object.fromEntries(
        listed.map((row) => [row.id, bankImportAccountProductKind(row)]),
      ),
    };
  } catch {
    logger.warn("budget.spend.reconcile_hints_failed");
    return null;
  }
}
