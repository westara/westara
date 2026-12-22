import "server-only";

import { and, eq, inArray, isNull, ne } from "drizzle-orm";

import {
  findStoredBankCsvImportHash,
  isBankCsvImportHash,
  rewriteBankCsvRefKeyAccount,
} from "@/lib/captain/ai/bank-csv-types-shared";

import {
  type BankCsvLinkedSlotHit,
  budgetActualsRowIsLinkableSlot,
  budgetActualsSoftIdentityKey,
  findBankCsvLinkedSlot,
  indexBankCsvLinkedSlots,
} from "@/lib/captain/budget/budget-actuals-identity-shared";
import { budgetTransactions } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";

const LINK_CHUNK = 200;

/** Holen/manual rows already linked to one of these line hashes (F7b). */
export async function loadLinkedImportSlots(
  db: CaptainDb,
  userId: string,
  hashes: readonly string[],
): Promise<Map<string, BankCsvLinkedSlotHit>> {
  const wanted = [...new Set(hashes.filter(Boolean))];
  const rows: {
    accountId: string | null;
    importHash: string | null;
    linkedImportHash: string | null;
  }[] = [];
  for (let i = 0; i < wanted.length; i += LINK_CHUNK) {
    const chunk = wanted.slice(i, i + LINK_CHUNK);
    rows.push(
      ...(await db
        .select({
          accountId: budgetTransactions.accountId,
          importHash: budgetTransactions.importHash,
          linkedImportHash: budgetTransactions.linkedImportHash,
        })
        .from(budgetTransactions)
        .where(
          and(
            eq(budgetTransactions.userId, userId),
            inArray(budgetTransactions.linkedImportHash, chunk),
          ),
        )),
    );
  }
  return indexBankCsvLinkedSlots(rows);
}

type LinkQueueRow = {
  id: string;
  accountId: string | null;
  date: string;
  amount: number;
  flow: string | null;
  importHash: string | null;
  splitRole: string | null;
  cleared: boolean | null;
  linkedImportHash: string | null;
  createdAt: Date;
};

/**
 * Free Holen/manual slot rows per soft key, oldest first. `rows` must come
 * ordered by `created_at, id` from SQL (microsecond precision, uuid tiebreak).
 * Each skipped ref line takes the head of its key's queue.
 */
export function buildImportSlotLinkQueues(
  rows: readonly LinkQueueRow[],
  claimedImportHashes: ReadonlySet<string>,
): Map<string, string[]> {
  // `rows` arrive ordered by the SQL (created_at µs, then id); a JS sort on
  // Date would only keep milliseconds and re-introduce ties.
  const sorted = rows;
  const queues = new Map<string, string[]>();
  for (const row of sorted) {
    if (!row.accountId) continue;
    if (!budgetActualsRowIsLinkableSlot(row, claimedImportHashes)) continue;
    const ident = budgetActualsSoftIdentityKey({
      accountId: row.accountId,
      date: row.date,
      amount: row.amount,
      flow: row.flow === "income" ? "income" : "expense",
    });
    if (!ident) continue;
    const queue = queues.get(ident) ?? [];
    queue.push(row.id);
    queues.set(ident, queue);
  }
  return queues;
}

/**
 * Link one slot row to a bank line. Only `linked_import_hash` changes:
 * import_hash, payee, category, notes, cleared, and updated_at stay.
 * Guarded by user and "not linked yet"; false when nothing was written.
 */
export async function linkImportSlotRow(
  db: CaptainDb,
  userId: string,
  rowId: string,
  lineImportHash: string,
): Promise<boolean> {
  const updated = await db
    .update(budgetTransactions)
    .set({ linkedImportHash: lineImportHash })
    .where(
      and(
        eq(budgetTransactions.id, rowId),
        eq(budgetTransactions.userId, userId),
        isNull(budgetTransactions.linkedImportHash),
      ),
    )
    .returning({ id: budgetTransactions.id });
  return updated.length > 0;
}

/**
 * Account move/merge (#370 S2-2): rescope a row's link to the target account.
 * Returns the new link, or null when another row of the user already holds
 * that link (the row becomes a plain slot again; the next upload relinks).
 */
export async function rewriteLinkedImportHashForAccount(
  db: CaptainDb,
  input: {
    userId: string;
    rowId: string;
    linkedImportHash: string | null;
    fromAccountId: string;
    toAccountId: string;
  },
): Promise<string | null> {
  const current = input.linkedImportHash?.trim() || "";
  if (!current) return null;
  const next = rewriteBankCsvRefKeyAccount(
    current,
    input.fromAccountId,
    input.toAccountId,
  );
  if (next === current) return current;
  const [taken] = await db
    .select({ id: budgetTransactions.id })
    .from(budgetTransactions)
    .where(
      and(
        eq(budgetTransactions.userId, input.userId),
        eq(budgetTransactions.linkedImportHash, next),
        ne(budgetTransactions.id, input.rowId),
      ),
    )
    .limit(1);
  return taken ? null : next;
}

/** A line a linked row stands for claims that row in the slot tally (preview parity). */
export function claimLinkedSlotsForLines(
  lines: readonly {
    importHash?: string | null;
    accountId?: string | null;
  }[],
  storedHashes: { has(hash: string): boolean },
  linkedSlots: ReadonlyMap<string, BankCsvLinkedSlotHit>,
  claimed: Set<string>,
): void {
  for (const line of lines) {
    if (!isBankCsvImportHash(line.importHash)) continue;
    if (findStoredBankCsvImportHash(line.importHash, storedHashes)) continue;
    const key = findStoredBankCsvImportHash(line.importHash, linkedSlots);
    if (
      key &&
      findBankCsvLinkedSlot(line.importHash, linkedSlots, line.accountId)
    ) {
      claimed.add(key);
    }
  }
}

/**
 * Alias hit on a legacy plain `ref:` link: upgrade linked_import_hash to the
 * line's own form (mirror of the S2-3 import_hash upgrade) so the slot tally
 * sees the line's kind (CAMT servicer vs other).
 */
export async function upgradeLinkedSlotAlias(
  db: CaptainDb,
  userId: string,
  linkedSlots: Map<string, BankCsvLinkedSlotHit>,
  importHash: string,
): Promise<void> {
  const linkedKey = findStoredBankCsvImportHash(importHash, linkedSlots);
  const hit = linkedKey ? linkedSlots.get(linkedKey) : undefined;
  if (!linkedKey || !hit || linkedKey === importHash) return;
  await db
    .update(budgetTransactions)
    .set({ linkedImportHash: importHash })
    .where(
      and(
        eq(budgetTransactions.userId, userId),
        eq(budgetTransactions.linkedImportHash, linkedKey),
      ),
    );
  linkedSlots.delete(linkedKey);
  linkedSlots.set(importHash, hit);
}
