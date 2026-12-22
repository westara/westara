/**
 * Portemonnaie S4-c (D4): the fleet rows net worth, the Konten total and the
 * sticky bar are built from. A foreign-currency Portemonnaie is left out.
 */

import "server-only";

import { and, inArray } from "drizzle-orm";
import {
  isFxCashWallet,
  withoutFxCashWalletRows,
} from "@/lib/captain/budget/budget-cash-fx-networth-shared";
import { linkedAccountIds } from "@/lib/captain/budget/budget-cash-linked-accounts";
import { isPortemonnaieEnabledForUser } from "@/lib/captain/budget/portemonnaie-enabled";
import { getFleetRowsForLedger } from "@/lib/captain/fleet";
import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import { cashWalletLinks } from "@/lib/db/cash-wallet-schema";
import { accounts } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function getNetWorthFleetRows(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<FleetRow[]> {
  const rows = await getFleetRowsForLedger(actorUserId, personFilter);
  if (!(await isPortemonnaieEnabledForUser(actorUserId))) {
    return rows;
  }
  const cashIds = [
    ...new Set(
      rows
        .filter((row) => row.accountType === "bank_cash")
        .map((row) => row.accountId),
    ),
  ];
  if (cashIds.length === 0) return rows;
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const excluded = await withHouseholdLedgerDb(scope, async (db) => {
    const found = await db
      .select({
        id: accounts.id,
        userId: accounts.userId,
        accountType: accounts.accountType,
        nativeCurrency: accounts.nativeCurrency,
        connectionStatus: accounts.connectionStatus,
        isPortemonnaie: accounts.isPortemonnaie,
      })
      .from(accounts)
      .where(
        and(
          inArray(accounts.id, cashIds),
          ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
        ),
      );
    const walletLinks = await db
      .select({ walletAccountId: cashWalletLinks.walletAccountId })
      .from(cashWalletLinks)
      .where(inArray(cashWalletLinks.walletAccountId, cashIds));
    const linkedWallets = new Set(walletLinks.map((l) => l.walletAccountId));
    const ids = new Set<string>();
    for (const userId of new Set(found.map((row) => row.userId))) {
      const mine = found.filter((row) => row.userId === userId);
      const linked = await linkedAccountIds(
        db,
        userId,
        mine.map((row) => row.id),
      );
      for (const row of mine) {
        if (
          isFxCashWallet({
            ...row,
            hasBankLink: linked.has(row.id),
            isLinkedWallet: linkedWallets.has(row.id),
          })
        ) {
          ids.add(row.id);
        }
      }
    }
    return ids;
  });
  return withoutFxCashWalletRows(rows, excluded, true);
}
