import "server-only";

import type { ParsedTransaction } from "@/lib/captain/core/types";
import { importCommitRowDedupKeys } from "@/lib/captain/import/import-dedup-shared";
import { remapImportTransactionsForCommit } from "@/lib/captain/import/import-instrument-map-shared";
import { applyTransactionAccountMapping } from "@/lib/captain/import/import-parser";
import type { HoldingSymbolRef } from "@/lib/captain/import/import-symbol-resolve-shared";
import {
  type TransactionAccountMapping,
  transactionAccountKey,
} from "@/lib/captain/import/import-transaction-accounts-shared";
import {
  cloneEconomicMatchIndex,
  consumeEconomicMatchKeys,
  type EconomicMatchIndex,
  type EconomicMatchIndexSnapshot,
  economicMatchIndexFromKeyCounts,
  economicMatchIndexFromSnapshot,
} from "@/lib/captain/logbook/logbook-soft-match-shared";

/** Same field names as ImportPreviewDedupOptions — pass the loader result as is. */
type PreviewDupeIndex = {
  existingTransactionHashes: ReadonlySet<string>;
  existingEconomicMatchIndex?: EconomicMatchIndex | EconomicMatchIndexSnapshot;
  existingEconomicKeyCounts?: ReadonlyMap<string, number>;
  existingExternalRefs?: ReadonlySet<string>;
};

function freshEconomicIndex(index: PreviewDupeIndex): EconomicMatchIndex {
  const source = index.existingEconomicMatchIndex;
  if (source && "slotsByKey" in source) return cloneEconomicMatchIndex(source);
  if (source) {
    return cloneEconomicMatchIndex(economicMatchIndexFromSnapshot(source));
  }
  return economicMatchIndexFromKeyCounts(index.existingEconomicKeyCounts);
}

/** Rows as persist would see them if every group were linked to `account`. */
function commitRowsForAccount(
  transactions: ParsedTransaction[],
  account: { id: string; name: string },
  symbolRefs: HoldingSymbolRef[],
): ParsedTransaction[] {
  const mapping: TransactionAccountMapping = {};
  for (const tx of transactions) {
    mapping[transactionAccountKey(tx.accountName)] = account.id;
  }
  const accountMapped = applyTransactionAccountMapping(
    transactions,
    mapping,
    new Map([[account.id, account.name]]),
  );
  return remapImportTransactionsForCommit(accountMapped, symbolRefs);
}

/**
 * For each transaction row, fleet account ids that already hold that trade.
 * Checked per depot, in file order, with the persist pipeline (account map →
 * instrument remap → importCommitRowDedupKeys) so "already there" here means
 * persist skips the row on that depot.
 */
export function duplicateAccountIdsByTransactionRow(
  transactions: ParsedTransaction[],
  accounts: ReadonlyArray<{ id: string; name: string }>,
  index: PreviewDupeIndex,
  symbolRefs: HoldingSymbolRef[] = [],
): Map<number, string[]> {
  const byRow = new Map<number, string[]>();
  for (const tx of transactions) byRow.set(tx.row, []);
  if (accounts.length === 0 || transactions.length === 0) return byRow;

  const existingRefs = index.existingExternalRefs ?? new Set<string>();

  for (const account of accounts) {
    const economic = freshEconomicIndex(index);
    const seenHashes = new Set(index.existingTransactionHashes);
    const seenRefs = new Set(existingRefs);

    for (const tx of commitRowsForAccount(transactions, account, symbolRefs)) {
      const { matchHashes, extKey, econKeys } = importCommitRowDedupKeys(
        tx,
        account.name,
      );
      const hashHit = matchHashes.some((hash) => seenHashes.has(hash));
      const extHit = extKey != null && seenRefs.has(extKey);
      const economicHit =
        !hashHit && !extHit
          ? consumeEconomicMatchKeys(economic, econKeys)
          : false;

      if (hashHit || extHit || economicHit) {
        byRow.get(tx.row)?.push(account.id);
      }
      for (const hash of matchHashes) seenHashes.add(hash);
      if (extKey) seenRefs.add(extKey);
    }
  }

  return byRow;
}
