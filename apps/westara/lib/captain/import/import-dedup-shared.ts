/** Client-safe transaction duplicate detection for import preview. */

import type {
  ImportRowFlag,
  ParsedTransaction,
} from "@/lib/captain/core/types";
import {
  cloneEconomicMatchIndex,
  consumeEconomicMatchKeys,
  type EconomicMatchIndex,
  type EconomicMatchIndexSnapshot,
  economicMatchIndexFromKeyCounts,
  economicMatchIndexFromSnapshot,
  logbookEconomicMatchKeysForRow,
  logbookExternalRefBareKey,
  logbookExternalRefMatchKey,
  logbookSoftMatchKey,
  resolveEconomicMatchAmount,
  snapshotEconomicMatchIndex,
} from "@/lib/captain/logbook/logbook-soft-match-shared";

export type TransactionDedupSets = {
  /** Row numbers that repeat a fingerprint already seen in the workbook. */
  workbookDuplicateRows: Set<number>;
  /**
   * Row numbers that match the logbook: import_hash, external ref, or
   * economic key (date · account · type · qty · amount · currency).
   */
  existingDuplicateRows: Set<number>;
  /**
   * Soft near-matches that are still importable (legacy path / ambiguous).
   * Prefer hard existing matches via economic multiset.
   */
  manualPossibleDuplicateRows: Set<number>;
};

export type TransactionDedupIndex = {
  existingImportHashes?: ReadonlySet<string>;
  /**
   * Slot-based economic index (settlement + notional per logbook row).
   * Preferred over existingEconomicKeyCounts.
   */
  existingEconomicMatchIndex?: EconomicMatchIndex | EconomicMatchIndexSnapshot;
  /**
   * @deprecated Flat multiset — converted to single-key slots when the
   * richer index is absent. Prefer existingEconomicMatchIndex.
   */
  existingEconomicKeyCounts?: ReadonlyMap<string, number>;
  /** `accountKey|externalRef` keys already present in the logbook. */
  existingExternalRefs?: ReadonlySet<string>;
  /**
   * @deprecated Preview no longer hard-skips on bare order ids. Same ticker
   * on two accounts is two positions; persist skip is per depot.
   */
  existingExternalRefsBare?: ReadonlySet<string>;
  /**
   * @deprecated Soft-only keys (symbol-based). Still warned, not auto-skipped.
   * Prefer economic match for hard skip.
   */
  manualSoftMatchKeys?: ReadonlySet<string>;
  /**
   * Fleet portfolio account names to try when the workbook account is still
   * unmapped (e.g. "Volksbank Depot" vs "VR Port NB" / "VR Port MB").
   */
  accountAliases?: readonly string[];
};

function txMatchHashes(tx: ParsedTransaction): string[] {
  const hashes = [tx.importHash];
  if (tx.importHashLegacy && tx.importHashLegacy !== tx.importHash) {
    hashes.push(tx.importHashLegacy);
  }
  return hashes;
}

function resolveEconomicIndex(
  index: Omit<TransactionDedupIndex, "existingImportHashes">,
): EconomicMatchIndex {
  if (index.existingEconomicMatchIndex) {
    const raw = index.existingEconomicMatchIndex;
    if ("slotsByKey" in raw) {
      return cloneEconomicMatchIndex(raw);
    }
    return cloneEconomicMatchIndex(economicMatchIndexFromSnapshot(raw));
  }
  return economicMatchIndexFromKeyCounts(index.existingEconomicKeyCounts);
}

export function economicMatchKeyForParsedTx(tx: ParsedTransaction): string {
  // Primary key (settlement) — kept for tests / diagnostics.
  const keys = logbookEconomicMatchKeysForRow({
    date: tx.transactionDate,
    accountKey: tx.accountName,
    type: tx.transactionType,
    qty: tx.quantity,
    amount: resolveEconomicMatchAmount({
      amount: tx.amount,
      qty: tx.quantity,
      price: tx.price,
    }),
    currency: tx.currency,
    price: tx.price,
  });
  return keys[0] ?? "";
}

export function economicMatchKeysForParsedTx(
  tx: ParsedTransaction,
  accountAliases?: readonly string[],
): string[] {
  return logbookEconomicMatchKeysForRow({
    date: tx.transactionDate,
    accountKey: tx.accountName,
    type: tx.transactionType,
    qty: tx.quantity,
    amount: tx.amount,
    currency: tx.currency,
    price: tx.price,
    accountAliases,
  });
}

export function externalRefMatchKeyForParsedTx(
  tx: ParsedTransaction,
): string | undefined {
  return logbookExternalRefMatchKey(tx.accountName, tx.externalRef);
}

/**
 * Logbook match keys for one commit-ready row on one fleet depot. `tx` must
 * already be account-mapped and instrument-remapped (its importHash is what
 * persist stores). Persist skip and the per-depot preview both use this.
 */
export function importCommitRowDedupKeys(
  tx: ParsedTransaction,
  fleetAccountName: string,
): { matchHashes: string[]; extKey: string | undefined; econKeys: string[] } {
  const matchHashes = [tx.importHash];
  if (tx.importHashLegacy && tx.importHashLegacy !== tx.importHash) {
    matchHashes.push(tx.importHashLegacy);
  }
  return {
    matchHashes,
    extKey: logbookExternalRefMatchKey(fleetAccountName, tx.externalRef),
    econKeys: logbookEconomicMatchKeysForRow({
      date: tx.transactionDate,
      accountKey: fleetAccountName,
      type: tx.transactionType,
      qty: tx.quantity,
      amount: tx.amount,
      currency: tx.currency,
      price: tx.price,
    }),
  };
}

export function buildTransactionDedupSets(
  transactions: ParsedTransaction[],
  existingImportHashes: ReadonlySet<string> = new Set(),
  index: Omit<TransactionDedupIndex, "existingImportHashes"> = {},
): TransactionDedupSets {
  const workbookDuplicateRows = new Set<number>();
  const existingDuplicateRows = new Set<number>();
  const manualPossibleDuplicateRows = new Set<number>();
  const firstRowByHash = new Map<string, number>();
  const firstRowByExternalRef = new Map<string, number>();
  const remainingEconomic = resolveEconomicIndex(index);
  const existingExternalRefs = index.existingExternalRefs ?? new Set<string>();
  const manualSoftMatchKeys = index.manualSoftMatchKeys ?? new Set<string>();
  const accountAliases = index.accountAliases ?? [];

  for (const tx of transactions) {
    const hashes = txMatchHashes(tx);
    let workbookDup = false;

    for (const hash of hashes) {
      const firstRow = firstRowByHash.get(hash);
      if (firstRow != null && firstRow !== tx.row) {
        workbookDup = true;
      } else if (firstRow == null) {
        firstRowByHash.set(hash, tx.row);
      }
    }

    // Same broker order id twice in one file → later row is a workbook duplicate.
    const extKey = externalRefMatchKeyForParsedTx(tx);
    const bareRef = logbookExternalRefBareKey(tx.externalRef);
    if (extKey) {
      const firstExtRow = firstRowByExternalRef.get(extKey);
      if (firstExtRow != null && firstExtRow !== tx.row) {
        workbookDup = true;
      } else if (firstExtRow == null) {
        firstRowByExternalRef.set(extKey, tx.row);
      }
    }
    if (bareRef) {
      const bareWorkbookKey = `bare:${bareRef}`;
      const firstBareRow = firstRowByExternalRef.get(bareWorkbookKey);
      if (firstBareRow != null && firstBareRow !== tx.row) {
        workbookDup = true;
      } else if (firstBareRow == null) {
        firstRowByExternalRef.set(bareWorkbookKey, tx.row);
      }
    }

    if (workbookDup) {
      workbookDuplicateRows.add(tx.row);
    }

    const econKeys = economicMatchKeysForParsedTx(tx, accountAliases);

    let existingDup = hashes.some((hash) => existingImportHashes.has(hash));

    if (!existingDup && extKey && existingExternalRefs.has(extKey)) {
      existingDup = true;
    }

    if (!existingDup && consumeEconomicMatchKeys(remainingEconomic, econKeys)) {
      existingDup = true;
    }

    if (existingDup) {
      existingDuplicateRows.add(tx.row);
    }

    // Soft warn only when not already hard-skipped (legacy symbol soft keys).
    if (!existingDup && !workbookDup && manualSoftMatchKeys.size > 0) {
      const softKey = logbookSoftMatchKey({
        date: tx.transactionDate,
        accountKey: tx.accountName,
        symbol: tx.symbol,
        type: tx.transactionType,
        qty: tx.quantity,
        price: tx.price,
      });
      if (manualSoftMatchKeys.has(softKey)) {
        manualPossibleDuplicateRows.add(tx.row);
      }
    }
  }

  return {
    workbookDuplicateRows,
    existingDuplicateRows,
    manualPossibleDuplicateRows,
  };
}

export function auditTransactionDuplicateFlags(
  tx: ParsedTransaction,
  dedup: TransactionDedupSets,
): ImportRowFlag[] {
  const flags: ImportRowFlag[] = [];

  if (dedup.workbookDuplicateRows.has(tx.row)) {
    flags.push({
      code: "duplicate_workbook",
      message:
        "Duplicate in workbook — same fingerprint or broker order id as an earlier row",
    });
  }

  if (dedup.existingDuplicateRows.has(tx.row)) {
    flags.push({
      code: "duplicate_existing",
      message:
        "Already in your logbook — matched by date, amount, quantity (and broker order id when present)",
    });
  }

  if (dedup.manualPossibleDuplicateRows.has(tx.row)) {
    flags.push({
      code: "duplicate_manual",
      message:
        "Possible match for a logged trade — review before importing to avoid double-counting",
    });
  }

  return flags;
}

export function isTransactionImportDuplicate(
  dedup: TransactionDedupSets,
  row: number,
): boolean {
  return (
    dedup.workbookDuplicateRows.has(row) || dedup.existingDuplicateRows.has(row)
  );
}

/** Simulates persist-layer dedup (hash + economic multiset + external ref). */
export function simulateTransactionDedup(
  transactions: ParsedTransaction[],
  existingHashes: Set<string> = new Set(),
  options: {
    economicKeyCounts?: Map<string, number>;
    economicMatchIndex?: EconomicMatchIndex | EconomicMatchIndexSnapshot;
    externalRefs?: Set<string>;
    externalRefsBare?: Set<string>;
    accountAliases?: readonly string[];
  } = {},
): { inserted: number; skipped: number } {
  let inserted = 0;
  let skipped = 0;
  const economic = options.economicMatchIndex
    ? "slotsByKey" in options.economicMatchIndex
      ? cloneEconomicMatchIndex(options.economicMatchIndex)
      : cloneEconomicMatchIndex(
          economicMatchIndexFromSnapshot(options.economicMatchIndex),
        )
    : economicMatchIndexFromKeyCounts(options.economicKeyCounts);
  const externalRefs = new Set(options.externalRefs ?? []);
  const seenHashes = new Set(existingHashes);
  const seenExt = new Set(externalRefs);
  const accountAliases = options.accountAliases ?? [];

  for (const tx of transactions) {
    const hashes = txMatchHashes(tx);
    const extKey = externalRefMatchKeyForParsedTx(tx);
    const econKeys = economicMatchKeysForParsedTx(tx, accountAliases);

    const hashHit = hashes.some((h) => seenHashes.has(h));
    const extHit = extKey != null && seenExt.has(extKey);
    const economicHit =
      !hashHit && !extHit
        ? consumeEconomicMatchKeys(economic, econKeys)
        : false;

    if (hashHit || extHit || economicHit) {
      skipped += 1;
      for (const h of hashes) seenHashes.add(h);
      if (extKey) seenExt.add(extKey);
      continue;
    }

    for (const h of hashes) {
      seenHashes.add(h);
      existingHashes.add(h);
    }
    if (extKey) seenExt.add(extKey);
    inserted += 1;
  }
  return { inserted, skipped };
}

export function countTransactionDuplicates(
  transactions: ParsedTransaction[],
  existingImportHashes: ReadonlySet<string> = new Set(),
  index: Omit<TransactionDedupIndex, "existingImportHashes"> = {},
): {
  workbook: number;
  existing: number;
  manual: number;
  importable: number;
} {
  const dedup = buildTransactionDedupSets(
    transactions,
    existingImportHashes,
    index,
  );
  const duplicateRows = new Set([
    ...dedup.workbookDuplicateRows,
    ...dedup.existingDuplicateRows,
  ]);
  return {
    workbook: dedup.workbookDuplicateRows.size,
    existing: dedup.existingDuplicateRows.size,
    manual: dedup.manualPossibleDuplicateRows.size,
    importable: transactions.length - duplicateRows.size,
  };
}

/** Build a multiset from a list of economic keys (e.g. from DB rows). */
export function countMapFromKeys(keys: Iterable<string>): Map<string, number> {
  const map = new Map<string, number>();
  for (const key of keys) {
    map.set(key, (map.get(key) ?? 0) + 1);
  }
  return map;
}

export {
  type EconomicMatchIndex,
  type EconomicMatchIndexSnapshot,
  economicMatchIndexFromSnapshot,
  snapshotEconomicMatchIndex,
};
