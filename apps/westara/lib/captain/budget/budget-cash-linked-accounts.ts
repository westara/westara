/**
 * Accounts with a live bank, eToro, WealthAPI, or IBKR link.
 * Leaf so FX snapshots do not import the withdrawal writer.
 */

import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";

import type { CaptainDb } from "@/lib/db";
import {
  bankAisConnections,
  etoroConnectCashAccounts,
  ibkrConnectCashAccounts,
  wealthapiConnectCashAccounts,
} from "@/lib/db/domain-schema";

export async function linkedAccountIds(
  db: CaptainDb,
  userId: string,
  ids: readonly string[],
): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const linked = new Set<string>();
  const remember = (id: string | null | undefined) => {
    if (id) linked.add(id);
  };
  const [ais, etoro, wealth, ibkr] = await Promise.all([
    db
      .select({ accountId: bankAisConnections.accountId })
      .from(bankAisConnections)
      .where(
        and(
          eq(bankAisConnections.userId, userId),
          inArray(bankAisConnections.accountId, [...ids]),
          sql`${bankAisConnections.status} <> 'revoked'`,
        ),
      ),
    db
      .select({ accountId: etoroConnectCashAccounts.accountId })
      .from(etoroConnectCashAccounts)
      .where(
        and(
          eq(etoroConnectCashAccounts.userId, userId),
          inArray(etoroConnectCashAccounts.accountId, [...ids]),
        ),
      ),
    db
      .select({ accountId: wealthapiConnectCashAccounts.accountId })
      .from(wealthapiConnectCashAccounts)
      .where(
        and(
          eq(wealthapiConnectCashAccounts.userId, userId),
          inArray(wealthapiConnectCashAccounts.accountId, [...ids]),
        ),
      ),
    db
      .select({ accountId: ibkrConnectCashAccounts.accountId })
      .from(ibkrConnectCashAccounts)
      .where(
        and(
          eq(ibkrConnectCashAccounts.userId, userId),
          inArray(ibkrConnectCashAccounts.accountId, [...ids]),
        ),
      ),
  ]);
  for (const row of ais) remember(row.accountId);
  for (const row of etoro) remember(row.accountId);
  for (const row of wealth) remember(row.accountId);
  for (const row of ibkr) remember(row.accountId);
  return linked;
}
