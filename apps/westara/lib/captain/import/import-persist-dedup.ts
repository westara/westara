import "server-only";

/**
 * Logbook rows already on the book, used by import preview and persist
 * to skip hashes, economic slots, and broker order ids.
 */

import { and, eq, sql } from "drizzle-orm";

import {
  addEconomicMatchRow,
  createEconomicMatchIndex,
  type EconomicMatchIndex,
  logbookEconomicMatchKeysForRow,
  logbookExternalRefBareKey,
  logbookExternalRefMatchKey,
  logbookSoftMatchKey,
} from "@/lib/captain/logbook/logbook-soft-match-shared";
import { withServiceDb } from "@/lib/db";
import { accounts, transactions } from "@/lib/db/domain-schema";

export async function getExistingTransactionImportHashes(
  userId: string,
): Promise<Set<string>> {
  return withServiceDb(async (db) => {
    const rows = await db
      .select({ hash: transactions.importHash })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          sql`${transactions.importHash} is not null`,
        ),
      );
    return new Set(
      rows
        .map((row) => row.hash)
        .filter((hash): hash is string => Boolean(hash)),
    );
  });
}

export type LogbookTransactionDedupIndex = {
  importHashes: Set<string>;
  /**
   * Slot-based economic index: each logbook row registers settlement + notional
   * keys so fee-inclusive bank exports match older gross qty×price rows.
   */
  economicMatchIndex: EconomicMatchIndex;
  /**
   * Flat multiset of primary economic keys (legacy callers / diagnostics).
   * Prefer economicMatchIndex for matching.
   */
  economicKeyCounts: Map<string, number>;
  /** `accountName|externalRef` for rows that stored a broker order id. */
  externalRefs: Set<string>;
  /** Broker order ids alone. Preview may still use these; persist skip is per depot. */
  externalRefsBare: Set<string>;
  /**
   * Soft symbol keys for manual rows only (legacy warn path).
   * Hard skip uses economicMatchIndex for all rows.
   */
  manualSoftMatchKeys: Set<string>;
};

/**
 * Full dedupe index for import preview + persist:
 * hashes, economic slots (all rows), external refs, legacy soft keys.
 */
export async function getLogbookTransactionDedupIndex(
  userId: string,
): Promise<LogbookTransactionDedupIndex> {
  return withServiceDb(async (db) => {
    const rows = await db
      .select({
        date: transactions.transactionDate,
        accountName: accounts.name,
        symbol: transactions.symbol,
        type: transactions.transactionType,
        qty: transactions.quantity,
        price: transactions.price,
        amount: transactions.amount,
        currency: transactions.currency,
        importHash: transactions.importHash,
        externalRef: transactions.externalRef,
      })
      .from(transactions)
      .innerJoin(accounts, eq(transactions.accountId, accounts.id))
      .where(eq(transactions.userId, userId));

    const importHashes = new Set<string>();
    const economicMatchIndex = createEconomicMatchIndex();
    const economicKeyCounts = new Map<string, number>();
    const externalRefs = new Set<string>();
    const externalRefsBare = new Set<string>();
    const manualSoftMatchKeys = new Set<string>();

    for (const row of rows) {
      if (row.importHash) importHashes.add(row.importHash);

      const qty = Number(row.qty);
      const amount = Number(row.amount);
      const price = row.price != null ? Number(row.price) : null;
      const econKeys = logbookEconomicMatchKeysForRow({
        date: String(row.date),
        accountKey: row.accountName,
        type: row.type,
        qty,
        amount,
        currency: row.currency ?? "EUR",
        price,
      });
      addEconomicMatchRow(economicMatchIndex, econKeys);
      if (econKeys[0]) {
        economicKeyCounts.set(
          econKeys[0],
          (economicKeyCounts.get(econKeys[0]) ?? 0) + 1,
        );
      }

      const extKey = logbookExternalRefMatchKey(
        row.accountName,
        row.externalRef,
      );
      if (extKey) externalRefs.add(extKey);
      const bareRef = logbookExternalRefBareKey(row.externalRef);
      if (bareRef) externalRefsBare.add(bareRef);

      if (!row.importHash) {
        manualSoftMatchKeys.add(
          logbookSoftMatchKey({
            date: String(row.date),
            accountKey: row.accountName,
            symbol: row.symbol,
            type: row.type,
            qty,
            price,
          }),
        );
      }
    }

    return {
      importHashes,
      economicMatchIndex,
      economicKeyCounts,
      externalRefs,
      externalRefsBare,
      manualSoftMatchKeys,
    };
  });
}

/**
 * Soft-match keys for manual logbook rows (import_hash IS NULL).
 * @deprecated Prefer getLogbookTransactionDedupIndex — kept for cash route compat.
 */
export async function getManualLogbookSoftMatchKeys(
  userId: string,
): Promise<Set<string>> {
  const index = await getLogbookTransactionDedupIndex(userId);
  return index.manualSoftMatchKeys;
}
