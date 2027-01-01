import "server-only";

import { and, inArray, ne } from "drizzle-orm";
import {
  isManualCashBalanceAccount,
  loadCashWalletBooks,
} from "@/lib/captain/accounts/cash-wallet-balance";
import {
  type AccountStatementRow,
  recheckStatementGap,
} from "@/lib/captain/budget/budget-statement-shared";
import { loadEurCashOpeningMetaByAccount } from "@/lib/captain/fleet/cash-opening-as-of";
import type { CaptainDb } from "@/lib/db";
import { accounts, bankAisConnections } from "@/lib/db/domain-schema";
import { ledgerUserIdPredicate } from "@/lib/household/ledger-scope";

/** The statement that speaks for an account's balance: the latest closing. */
function latestClosingByAccount(
  statements: readonly AccountStatementRow[],
): Map<string, AccountStatementRow> {
  const latest = new Map<string, AccountStatementRow>();
  for (const row of statements) {
    if (!row.accountId || row.closingBalance == null || !row.periodEnd)
      continue;
    const known = latest.get(row.accountId);
    const order = known
      ? row.periodEnd.localeCompare(known.periodEnd ?? "")
      : 1;
    if (
      !known ||
      order > 0 ||
      (order === 0 && row.createdAt > known.createdAt)
    ) {
      latest.set(row.accountId, row);
    }
  }
  return latest;
}

/**
 * The import stores the gap it saw and never looks again. Reads each account's
 * latest closing against the balance the account shows for that day. An older
 * statement only keeps a gap when its own file does not add up. Reads only;
 * costs nothing while no statement has a gap.
 */
export async function recheckStatementGaps(
  db: CaptainDb,
  userIds: readonly string[],
  statements: readonly AccountStatementRow[],
): Promise<AccountStatementRow[]> {
  const open = statements.filter((row) => row.integrityStatus === "gap");
  if (open.length === 0) return [...statements];
  const ids = [
    ...new Set(open.flatMap((row) => (row.accountId ? [row.accountId] : []))),
  ];
  const latest = latestClosingByAccount(statements);
  const asOf = new Map(
    ids.flatMap((id): [string, string][] => {
      const day = latest.get(id)?.periodEnd?.slice(0, 10);
      return day ? [[id, day]] : [];
    }),
  );
  const [accountRows, links, books, openings] = await Promise.all([
    db
      .select({
        id: accounts.id,
        accountType: accounts.accountType,
        connectionStatus: accounts.connectionStatus,
        nativeCurrency: accounts.nativeCurrency,
        isActive: accounts.isActive,
      })
      .from(accounts)
      .where(
        and(
          inArray(accounts.id, ids),
          ledgerUserIdPredicate(accounts.userId, [...userIds]),
        ),
      ),
    db
      .select({ accountId: bankAisConnections.accountId })
      .from(bankAisConnections)
      .where(
        and(
          inArray(bankAisConnections.accountId, ids),
          ledgerUserIdPredicate(bankAisConnections.userId, [...userIds]),
          ne(bankAisConnections.status, "revoked"),
        ),
      ),
    loadCashWalletBooks(db, userIds, ids, asOf),
    loadEurCashOpeningMetaByAccount(db, userIds, ids),
  ]);
  const linked = new Set(links.map((link) => link.accountId));
  const accountById = new Map(accountRows.map((row) => [row.id, row]));
  return statements.map((row) => {
    if (row.integrityStatus !== "gap") return row;
    if (!row.accountId) return recheckStatementGap(row, null);
    const account = accountById.get(row.accountId);
    const book = books.get(row.accountId);
    return recheckStatementGap(row, {
      manualCash:
        latest.get(row.accountId)?.id === row.id &&
        account != null &&
        isManualCashBalanceAccount({
          accountType: String(account.accountType),
          connectionStatus: account.connectionStatus,
          hasBankLink: linked.has(row.accountId),
          nativeCurrency: account.nativeCurrency,
          isActive: account.isActive,
        }),
      balance: book?.hasLogbook ? book.balance : null,
      cashOpening: openings.get(row.accountId) ?? null,
    });
  });
}
