import "server-only";

/**
 * Drop Holen snapshot Kaufs when a depot CSV lands on the same book.
 * Logbook stays SSOT — snapshot lots are Wert placeholders, not bookings.
 */

import { and, eq, inArray, like, or } from "drizzle-orm";

import {
  BANK_AIS_DEPOT_HOLDING_NOTE,
  bankAisDepotSnapshotIdsReplacedByImport,
  isBankAisDepotHoldingSnapshotHash,
  isBankAisDepotHoldingSnapshotNote,
} from "@/lib/captain/bank-ais/bank-ais-depot-shared";
import type { ParsedTransaction } from "@/lib/captain/core/types";
import {
  resolveImportTransactionAccountId,
  type TransactionAccountMapping,
} from "@/lib/captain/import/import-transaction-accounts-shared";
import type { CaptainDb } from "@/lib/db";
import { transactions, userInstruments } from "@/lib/db/domain-schema";

export async function purgeAisDepotSnapshotsReplacedByImport(input: {
  db: CaptainDb;
  userId: string;
  transactions: readonly ParsedTransaction[];
  transactionAccountMapping: TransactionAccountMapping | undefined;
  accountIdByName: Map<string, string>;
  existingHashes: Set<string>;
  existingHashesByAccount: Map<string, Set<string>>;
}): Promise<void> {
  if (input.transactions.length === 0) return;

  const incoming = input.transactions.flatMap((tx) => {
    const accountId = resolveImportTransactionAccountId(
      tx,
      input.transactionAccountMapping,
      input.accountIdByName,
    );
    if (!accountId) return [];
    return [
      {
        accountId,
        symbol: tx.symbol,
        isin: tx.isin ?? null,
        wkn: tx.wkn ?? null,
      },
    ];
  });
  if (incoming.length === 0) return;

  const snapshotRows = await input.db
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      symbol: transactions.symbol,
      notes: transactions.notes,
      importHash: transactions.importHash,
      isin: userInstruments.isin,
      wkn: userInstruments.wkn,
    })
    .from(transactions)
    .leftJoin(
      userInstruments,
      and(
        eq(userInstruments.userId, input.userId),
        eq(userInstruments.symbol, transactions.symbol),
      ),
    )
    .where(
      and(
        eq(transactions.userId, input.userId),
        or(
          eq(transactions.notes, BANK_AIS_DEPOT_HOLDING_NOTE),
          like(transactions.importHash, "bankais:%:sec:%:pos:%"),
        ),
      ),
    );
  const snapshots = snapshotRows.filter(
    (row) =>
      isBankAisDepotHoldingSnapshotNote(row.notes) ||
      isBankAisDepotHoldingSnapshotHash(row.importHash),
  );
  const dropIds = bankAisDepotSnapshotIdsReplacedByImport({
    snapshots,
    incoming,
  });
  if (dropIds.length === 0) return;

  await input.db
    .delete(transactions)
    .where(
      and(
        eq(transactions.userId, input.userId),
        inArray(transactions.id, dropIds),
      ),
    );
  const dropped = new Set(dropIds);
  for (const row of snapshots) {
    if (!dropped.has(row.id) || !row.importHash) continue;
    input.existingHashes.delete(row.importHash);
    input.existingHashesByAccount.get(row.accountId)?.delete(row.importHash);
  }
}
