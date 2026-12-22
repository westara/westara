import "server-only";

import { and, eq, inArray, like, or } from "drizzle-orm";

import {
  isBankAisContentImportHash,
  isBankAisImportHash,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { buildAisSkipHashLookup } from "@/lib/captain/bank-ais/bank-ais-skip-hash-lookup-shared";
import { loadClearedTwinPartners } from "@/lib/captain/budget/budget-actuals-cleared-twin";
import { budgetActualsDropBrokenClearedTwins } from "@/lib/captain/budget/budget-actuals-cleared-twin-shared";
import type { BudgetActualsAisRemintStored } from "@/lib/captain/budget/budget-actuals-identity-shared";
import { budgetActualsSoftIdentityKey } from "@/lib/captain/budget/budget-actuals-identity-shared";
import { occupiesImportSkipSlotClause } from "@/lib/captain/budget/budget-transactions-rollup";
import { revealBudgetTransactionRows } from "@/lib/captain/crypto/household-envelope";
import { budgetTransactions } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";

const EXACT_CHUNK = 200;
const LIKE_CHUNK = 40;

export type StoredImportHashHit = {
  id: string;
  accountId: string | null;
};

/**
 * Stored import hashes that can skip these incoming rows.
 * Index lookups only — never `import_hash LIKE 'bankais:%'` of the whole book
 * while a tenant transaction is open.
 */
export async function loadStoredImportHashesForSkip(
  db: CaptainDb,
  userId: string,
  hashes: readonly (string | null | undefined)[],
): Promise<Map<string, StoredImportHashHit>> {
  const lookup = buildAisSkipHashLookup(hashes);
  const found = new Map<string, StoredImportHashHit>();
  const take = (
    rows: readonly {
      id: string;
      importHash: string | null;
      accountId: string | null;
    }[],
  ) => {
    for (const row of rows) {
      if (!row.importHash || found.has(row.importHash)) continue;
      found.set(row.importHash, { id: row.id, accountId: row.accountId });
    }
  };

  for (let i = 0; i < lookup.exact.length; i += EXACT_CHUNK) {
    const chunk = lookup.exact.slice(i, i + EXACT_CHUNK);
    if (chunk.length === 0) continue;
    const rows = await db
      .select({
        id: budgetTransactions.id,
        importHash: budgetTransactions.importHash,
        accountId: budgetTransactions.accountId,
      })
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, userId),
          inArray(budgetTransactions.importHash, chunk),
        ),
      );
    take(rows);
  }

  for (let i = 0; i < lookup.likePatterns.length; i += LIKE_CHUNK) {
    const patterns = lookup.likePatterns.slice(i, i + LIKE_CHUNK);
    const match = or(
      ...patterns.map((pattern) =>
        like(budgetTransactions.importHash, pattern),
      ),
    );
    if (!match) continue;
    const rows = await db
      .select({
        id: budgetTransactions.id,
        importHash: budgetTransactions.importHash,
        accountId: budgetTransactions.accountId,
      })
      .from(budgetTransactions)
      .where(and(eq(budgetTransactions.userId, userId), match));
    take(rows);
  }

  return found;
}

export type AisIdentitySkipIndex = {
  /**
   * Non-content AIS rows, for the remint payee check. Slot counts are not
   * read here: persist tallies them itself (budget-transactions-bulk.ts).
   */
  rows: Map<string, BudgetActualsAisRemintStored[]>;
};

/**
 * Identity skip for these accounts and booking days.
 * Decrypts that slice only, not every Holen row on the book.
 */
export async function loadAisIdentitySkipIndex(
  db: CaptainDb,
  userId: string,
  points: readonly { accountId: string; date: string }[],
): Promise<AisIdentitySkipIndex> {
  const accountIds = [
    ...new Set(points.map((point) => point.accountId).filter(Boolean)),
  ];
  const dates = [...new Set(points.map((point) => point.date).filter(Boolean))];
  const rows = new Map<string, BudgetActualsAisRemintStored[]>();
  if (accountIds.length === 0 || dates.length === 0) return { rows };
  const stored = await db
    .select({
      id: budgetTransactions.id,
      importHash: budgetTransactions.importHash,
      payee: budgetTransactions.payee,
      bankPayee: budgetTransactions.bankPayee,
      accountId: budgetTransactions.accountId,
      date: budgetTransactions.date,
      amount: budgetTransactions.amount,
      flow: budgetTransactions.flow,
      splitRole: budgetTransactions.splitRole,
      cleared: budgetTransactions.cleared,
      transferPairId: budgetTransactions.transferPairId,
    })
    .from(budgetTransactions)
    .where(
      and(
        eq(budgetTransactions.userId, userId),
        inArray(budgetTransactions.accountId, accountIds),
        inArray(budgetTransactions.date, dates),
        occupiesImportSkipSlotClause(),
      ),
    );
  const revealed = await revealBudgetTransactionRows(stored);
  // Broken hidden twins (cross-account, orphan, no pair) stand for no other
  // line; same rule as the bulk persist. Exact same-hash skips stay above.
  const slotRows = budgetActualsDropBrokenClearedTwins(
    revealed,
    await loadClearedTwinPartners(db, [userId], revealed),
  );
  for (const row of slotRows) {
    if (!row.accountId) continue;
    const flow = row.flow === "income" ? "income" : "expense";
    const ident = budgetActualsSoftIdentityKey({
      accountId: row.accountId,
      date: String(row.date),
      amount: Number(row.amount),
      flow,
    });
    if (!row.importHash || !isBankAisImportHash(row.importHash)) continue;
    if (!ident) continue;
    if (isBankAisContentImportHash(row.importHash)) continue;
    const list = rows.get(ident) ?? [];
    list.push({
      importHash: row.importHash,
      payee: row.payee ?? "",
      bankPayee: row.bankPayee ?? null,
      accountId: row.accountId,
    });
    rows.set(ident, list);
  }
  return { rows };
}
