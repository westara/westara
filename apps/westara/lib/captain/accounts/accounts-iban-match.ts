import "server-only";

import { fullIbanMatchAccountIds } from "@/lib/captain/accounts/account-iban-shared";
import { revealRowsAccountBookFields } from "@/lib/captain/crypto/household-envelope";
import { accounts } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

/**
 * Ids of the accounts the actor can list (same household scope as
 * `getAccountsSettings`) whose stored full IBAN equals `fileIban`. The full
 * stored IBAN stays on the server; the caller gets ids only.
 */
export async function findFullIbanMatchAccountIds(
  actorUserId: string,
  fileIban: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<string[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  const rows = await withHouseholdLedgerDb(scope, (db) =>
    db
      .select({
        id: accounts.id,
        householdId: accounts.householdId,
        iban: accounts.iban,
      })
      .from(accounts)
      .where(ledgerUserIdPredicate(accounts.userId, scope.filterUserIds)),
  );
  // Household books keep `iban` sealed; compare the plain value.
  const revealed = await revealRowsAccountBookFields(rows);
  return fullIbanMatchAccountIds(fileIban, revealed);
}

/** Stored full IBAN of one account row the caller already scoped, revealed. */
export async function revealStoredAccountIban(row: {
  householdId: string | null;
  iban: string | null;
}): Promise<string | null> {
  const [revealed] = await revealRowsAccountBookFields([{ ...row }]);
  return revealed?.iban ?? null;
}
