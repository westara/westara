import "server-only";

import { createHash } from "node:crypto";

import { and, eq, inArray, sql } from "drizzle-orm";
import { openingBalanceImportHash } from "@/lib/captain/fleet/holdings-from-logbook-shared";
import { pickCanonicalOpeningBalanceId } from "@/lib/captain/fleet/holdings-opening-balance-shared";
import type { CaptainDb } from "@/lib/db";
import { transactions } from "@/lib/db/domain-schema";
import { ledgerUserIdPredicate } from "@/lib/household/ledger-scope";

/**
 * Canonical EUR cash-opening date per account.
 * Same row `readCanonicalCashOpeningBalance` would overwrite.
 */
export async function loadEurCashOpeningAsOfByAccount(
  db: CaptainDb,
  userIds: readonly string[],
  accountIds: readonly string[],
): Promise<Map<string, string>> {
  const ids = [...new Set(accountIds.map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0 || userIds.length === 0) return new Map();
  const rows = await db
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      importHash: transactions.importHash,
      transactionDate: transactions.transactionDate,
    })
    .from(transactions)
    .where(
      and(
        ledgerUserIdPredicate(transactions.userId, [...userIds]),
        inArray(transactions.accountId, ids),
        eq(transactions.transactionType, "opening_balance"),
        sql`upper(${transactions.symbol}) = 'EUR'`,
      ),
    );
  const byAccount = new Map<string, typeof rows>();
  for (const row of rows) {
    const accountId = row.accountId?.trim();
    if (!accountId) continue;
    const list = byAccount.get(accountId) ?? [];
    list.push(row);
    byAccount.set(accountId, list);
  }
  const out = new Map<string, string>();
  for (const [accountId, list] of byAccount) {
    const preferred = createHash("sha256")
      .update(openingBalanceImportHash(accountId, "EUR"))
      .digest("hex");
    const canonicalId = pickCanonicalOpeningBalanceId(
      list.map((row) => ({
        id: row.id,
        importHash: row.importHash,
        transactionDate: String(row.transactionDate).slice(0, 10),
      })),
      preferred,
    );
    const hit = list.find((row) => row.id === canonicalId);
    const date = hit ? String(hit.transactionDate).slice(0, 10) : "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) out.set(accountId, date);
  }
  return out;
}
