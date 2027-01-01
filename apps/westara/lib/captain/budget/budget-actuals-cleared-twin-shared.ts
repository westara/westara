/**
 * Hidden twins (cleared + import_hash: a reconcile drop or a merge
 * tombstone) on the soft / C-1 / Holen duplicate paths. A hidden row may
 * stand for *another* incoming line only while it is a sound twin: it has a
 * `transfer_pair_id` and a partner with that pair id is visible on the same
 * account. Orphans, cross-account drops and rows without a pair id do not
 * count; the account then has no visible row for that booking.
 * Exact same-hash matches (alias, legacy claim) never come through here.
 * Preview and persist share these helpers.
 */

import { budgetActualsContentKey } from "@/lib/captain/ai/bank-csv-types-shared";
import {
  isBankAisContentImportHash,
  isBankAisImportHash,
} from "@/lib/captain/bank-ais/bank-ais-import-hash-shared";
import { bankFileRowNames } from "@/lib/captain/budget/bank-booking-identity-shared";
import { budgetActualsSoftIdentityKey } from "@/lib/captain/budget/budget-actuals-identity-shared";
import { budgetTransactionIsInboxHidden } from "@/lib/captain/budget/budget-transactions-shared";

export type ClearedTwinRow = {
  accountId?: string | null;
  cleared?: boolean | null;
  importHash?: string | null;
  splitRole?: string | null;
  transferPairId?: string | null;
  /**
   * Server verdict stamped by the import-impact read, which loads partners
   * outside the preview months. Wins over the loaded ledger.
   */
  clearedTwinCovers?: boolean | null;
};

export type ClearedTwinPartner = {
  accountId?: string | null;
  cleared?: boolean | null;
  transferPairId?: string | null;
};

/** Cleared hashed row that is not a split identity or leg. */
export function budgetActualsIsClearedHashedTwin(row: ClearedTwinRow): boolean {
  if (row.splitRole === "identity" || row.splitRole === "leg") return false;
  return budgetTransactionIsInboxHidden({
    cleared: row.cleared === true,
    importHash: row.importHash ?? null,
    splitRole: null,
  });
}

/** Pair ids whose partners decide a hidden twin (persist loads these). */
export function clearedTwinPairIds(rows: readonly ClearedTwinRow[]): string[] {
  const ids = new Set<string>();
  for (const row of rows) {
    const pairId = row.transferPairId?.trim();
    if (pairId && budgetActualsIsClearedHashedTwin(row)) ids.add(pairId);
  }
  return [...ids];
}

export function indexClearedTwinPartners<T extends ClearedTwinPartner>(
  rows: Iterable<T>,
): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const row of rows) {
    const pairId = row.transferPairId?.trim();
    if (!pairId) continue;
    out.set(pairId, [...(out.get(pairId) ?? []), row]);
  }
  return out;
}

/**
 * True when the row may stand for another incoming line: any row that is
 * not a hidden twin, or a sound twin (visible partner on the same account).
 */
export function budgetActualsClearedTwinStillCovers(
  row: ClearedTwinRow,
  partners: ReadonlyMap<string, readonly ClearedTwinPartner[]>,
): boolean {
  if (!budgetActualsIsClearedHashedTwin(row)) return true;
  if (typeof row.clearedTwinCovers === "boolean") return row.clearedTwinCovers;
  const pairId = row.transferPairId?.trim();
  const accountId = row.accountId?.trim();
  if (!pairId || !accountId) return false;
  // The row itself is cleared, so it never counts as its own partner.
  return (partners.get(pairId) ?? []).some(
    (partner) =>
      partner.cleared !== true && partner.accountId?.trim() === accountId,
  );
}

/** Rows minus broken hidden twins. Partners default to the rows themselves. */
export function budgetActualsDropBrokenClearedTwins<T extends ClearedTwinRow>(
  rows: readonly T[],
  partners: ReadonlyMap<
    string,
    readonly ClearedTwinPartner[]
  > = indexClearedTwinPartners(rows),
): T[] {
  return rows.filter((row) =>
    budgetActualsClearedTwinStillCovers(row, partners),
  );
}

export type BudgetActualsAisIdentityRow = {
  importHash: string;
  payee: string;
  bankPayee?: string | null;
  accountId?: string | null;
};

/**
 * Holen dedupe maps from stored slot rows (persist): content keys per
 * account and Holen identity rows per soft key. Pass rows without broken
 * hidden twins.
 */
export function budgetActualsHolenDedupeIndex(
  rows: readonly {
    accountId?: string | null;
    date: string | Date;
    amount?: string | number | null;
    flow?: string | null;
    payee?: string | null;
    bankPayee?: string | null;
    importHash?: string | null;
  }[],
  into: {
    contentSeen: Map<string, Set<string>>;
    aisIdentityRows: Map<string, BudgetActualsAisIdentityRow[]>;
  } = { contentSeen: new Map(), aisIdentityRows: new Map() },
): typeof into {
  const { contentSeen, aisIdentityRows } = into;
  for (const row of rows) {
    if (!row.accountId) continue;
    const flow = row.flow === "income" ? "income" : "expense";
    const date = String(row.date);
    const amount = Number(row.amount);
    const set = contentSeen.get(row.accountId) ?? new Set<string>();
    for (const description of [
      row.bankPayee || row.payee || "",
      ...bankFileRowNames(row).slice(0, 1),
    ]) {
      set.add(budgetActualsContentKey({ date, amount, description, flow }));
    }
    contentSeen.set(row.accountId, set);
    const hash = row.importHash;
    if (!hash || !isBankAisImportHash(hash) || isBankAisContentImportHash(hash))
      continue;
    const ident = budgetActualsSoftIdentityKey({
      accountId: row.accountId,
      date,
      amount,
      flow,
    });
    if (!ident) continue;
    const list = aisIdentityRows.get(ident) ?? [];
    list.push({
      importHash: hash,
      payee: row.payee ?? "",
      bankPayee: row.bankPayee ?? null,
      accountId: row.accountId,
    });
    aisIdentityRows.set(ident, list);
  }
  return into;
}
