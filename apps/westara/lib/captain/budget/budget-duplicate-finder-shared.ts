/** Find same-day same-amount booking twins, including across accounts. */

import { normalizeIban } from "@/lib/captain/accounts/account-iban-shared";
import {
  isBankCsvLegacyContentHash,
  parseBankCsvImportRefFromHash,
} from "@/lib/captain/ai/bank-csv-types-shared";
import { budgetActualsBookingPayeeText } from "@/lib/captain/budget/budget-actuals-identity-shared";
import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";

export type BudgetDuplicatePairKind = "same-account" | "cross-account";

export type BudgetDuplicateFinderPair = {
  kind: BudgetDuplicatePairKind;
  /** Cross-account: true only when the statement owner matched a row. Same-account: always true. */
  ownerKnown: boolean;
  keepId: string;
  dropId: string;
  keep: BudgetTransactionRow;
  drop: BudgetTransactionRow;
  score: number;
};

export type BudgetDuplicateFinderAccount = {
  id: string;
  iban?: string | null;
};

function signedAmount(
  row: Pick<BudgetTransactionRow, "amount" | "flow">,
): number {
  const amount = Math.abs(Number(row.amount));
  if (!Number.isFinite(amount)) return 0;
  return row.flow === "income" ? amount : -amount;
}

function amountKey(
  row: Pick<BudgetTransactionRow, "date" | "amount" | "flow">,
): string | null {
  const date = row.date.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const signed = signedAmount(row);
  if (!signed) return null;
  return `${date}|${signed.toFixed(2)}`;
}

export function budgetRowBankRef(
  row: Pick<BudgetTransactionRow, "importHash">,
): string | null {
  return parseBankCsvImportRefFromHash(row.importHash);
}

function textBlob(row: BudgetTransactionRow): string {
  return foldEuropeanLetters(
    `${budgetActualsBookingPayeeText(row)} ${row.notes ?? ""} ${row.importNote ?? ""}`,
  )
    .replace(/[\s-]+/g, "")
    .toUpperCase();
}

/**
 * Own-account transfers are not duplicates: opposite signs on the same day
 * and amount, plus a transfer category or the other account's IBAN in the text.
 */
export function isBudgetOwnAccountTransferPair(
  left: BudgetTransactionRow,
  right: BudgetTransactionRow,
  accounts: readonly BudgetDuplicateFinderAccount[] = [],
): boolean {
  if (left.id === right.id) return false;
  if (left.date.trim() !== right.date.trim()) return false;
  if (left.flow === right.flow) return false;
  if (Math.abs(Math.abs(left.amount) - Math.abs(right.amount)) > 0.01) {
    return false;
  }
  if (left.transferPairId && left.transferPairId === right.transferPairId) {
    return true;
  }
  if (
    isBudgetAccountTransferCategory(left.category) ||
    isBudgetAccountTransferCategory(right.category)
  ) {
    return true;
  }
  const ibanById = new Map(
    accounts
      .map((account) => [account.id, normalizeIban(account.iban)] as const)
      .filter((entry): entry is readonly [string, string] => Boolean(entry[1])),
  );
  const leftIban = left.accountId ? ibanById.get(left.accountId) : undefined;
  const rightIban = right.accountId ? ibanById.get(right.accountId) : undefined;
  if (leftIban && textBlob(right).includes(leftIban)) return true;
  if (rightIban && textBlob(left).includes(rightIban)) return true;
  return false;
}

function preferKeep(
  left: BudgetTransactionRow,
  right: BudgetTransactionRow,
  ibanOwnerAccountId: string | null,
): { keep: BudgetTransactionRow; drop: BudgetTransactionRow } {
  const owner = ibanOwnerAccountId?.trim() ?? "";
  if (owner && left.accountId !== right.accountId) {
    if (left.accountId === owner) return { keep: left, drop: right };
    if (right.accountId === owner) return { keep: right, drop: left };
  }
  const leftRef = Boolean(budgetRowBankRef(left));
  const rightRef = Boolean(budgetRowBankRef(right));
  if (leftRef !== rightRef) {
    return leftRef ? { keep: left, drop: right } : { keep: right, drop: left };
  }
  return left.createdAt <= right.createdAt
    ? { keep: left, drop: right }
    : { keep: right, drop: left };
}

const BANK_AIS_CONTENT_PREFIX = "bankais:content:";
const BANK_AIS_PREFIX = "bankais:";

type BudgetDuplicateIdentity =
  | { kind: "none" }
  | { kind: "csv-ref"; ref: string }
  | { kind: "csv-content"; base: string; occurrence: number }
  | { kind: "ais-provider"; id: string }
  | { kind: "ais-content"; body: string }
  | { kind: "opaque"; raw: string };

/** Legacy `bankcsv:date|amt|text` plus an in-file `#n` occurrence of that base. */
function csvContentIdentity(
  importHash: string,
): { base: string; occurrence: number } | null {
  const occ = importHash.match(/#(\d+)$/);
  const base = occ ? importHash.slice(0, -occ[0].length) : importHash;
  if (!isBankCsvLegacyContentHash(base)) return null;
  const occurrence = occ ? Number(occ[1]) : 1;
  if (!Number.isInteger(occurrence) || occurrence < 1) return null;
  return { base, occurrence };
}

function budgetDuplicateIdentity(
  row: Pick<BudgetTransactionRow, "importHash">,
): BudgetDuplicateIdentity {
  const hash = row.importHash?.trim() ?? "";
  if (!hash) return { kind: "none" };
  const ref = parseBankCsvImportRefFromHash(hash);
  if (ref) return { kind: "csv-ref", ref };
  const content = csvContentIdentity(hash);
  if (content) return { kind: "csv-content", ...content };
  if (hash.startsWith(BANK_AIS_CONTENT_PREFIX)) {
    return {
      kind: "ais-content",
      body: hash.slice(BANK_AIS_CONTENT_PREFIX.length),
    };
  }
  if (hash.startsWith(BANK_AIS_PREFIX)) {
    return { kind: "ais-provider", id: hash };
  }
  return { kind: "opaque", raw: hash };
}

/**
 * Score when the two stored identities cannot both be real bookings.
 * Null means leave the pair alone (two real lines that share a day and amount).
 * 1 = same bank ref or same Open Banking provider id. 0.9 = content-hash twin.
 */
function budgetDuplicateTwinScore(
  left: BudgetTransactionRow,
  right: BudgetTransactionRow,
): number | null {
  const leftParent = left.splitParentId?.trim() ?? "";
  const rightParent = right.splitParentId?.trim() ?? "";
  if (leftParent && leftParent === rightParent) return null;
  // F7b: a linked row stands for one bank line. Deleting it would unlink that
  // line, so only two rows naming the very same line are a twin.
  const leftLink = left.linkedImportHash?.trim() ?? "";
  const rightLink = right.linkedImportHash?.trim() ?? "";
  if ((leftLink || rightLink) && leftLink !== rightLink) return null;

  const a = budgetDuplicateIdentity(left);
  const b = budgetDuplicateIdentity(right);
  if (a.kind === "none" && b.kind === "none") return null;
  if (a.kind === "csv-ref" && b.kind === "csv-ref") {
    return a.ref === b.ref ? 1 : null;
  }
  if (a.kind === "csv-content" && b.kind === "csv-content") {
    if (a.base !== b.base || a.occurrence !== b.occurrence) return null;
    return 0.9;
  }
  if (a.kind === "ais-provider" && b.kind === "ais-provider") {
    return a.id === b.id ? 1 : null;
  }
  if (a.kind === "ais-content" && b.kind === "ais-content") {
    return a.body === b.body ? 0.9 : null;
  }
  const legacyVsRef =
    (a.kind === "csv-content" && a.occurrence === 1 && b.kind === "csv-ref") ||
    (b.kind === "csv-content" && b.occurrence === 1 && a.kind === "csv-ref");
  if (legacyVsRef) return 0.9;
  if (a.kind === "opaque" && b.kind === "opaque" && a.raw === b.raw) return 0.9;
  return null;
}

function ibanOwnerAccountIdForPair(
  left: BudgetTransactionRow,
  right: BudgetTransactionRow,
  explicitOwner: string | null,
): string | null {
  const explicit = explicitOwner?.trim() ?? "";
  if (
    explicit &&
    (left.accountId === explicit || right.accountId === explicit)
  ) {
    return explicit;
  }
  return null;
}

function pairKind(
  left: BudgetTransactionRow,
  right: BudgetTransactionRow,
): BudgetDuplicatePairKind | null {
  const a = left.accountId?.trim() ?? "";
  const b = right.accountId?.trim() ?? "";
  if (!a || !b) return null;
  return a === b ? "same-account" : "cross-account";
}

/**
 * Same booking date + same signed amount, and the stored identities cannot
 * both be real. A content hash and its `#n` occurrence, two different
 * Open Banking ids, two manuals, and two legs of one split are not twins.
 * A legacy content hash next to a ref key, or the same content hash twice,
 * still is. A row linked to a bank line pairs only with the same link.
 */
export function findBudgetDuplicatePairs(
  rows: readonly BudgetTransactionRow[],
  options: {
    accounts?: readonly BudgetDuplicateFinderAccount[];
    /** Cross-account keep preference when the statement IBAN owner is known. */
    ibanOwnerAccountId?: string | null;
  } = {},
): BudgetDuplicateFinderPair[] {
  const groups = new Map<string, BudgetTransactionRow[]>();
  for (const row of rows) {
    const key = amountKey(row);
    if (!key) continue;
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }

  const candidates: BudgetDuplicateFinderPair[] = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        const left = group[i];
        const right = group[j];
        if (!left || !right) continue;
        const kind = pairKind(left, right);
        if (!kind) continue;
        if (isBudgetOwnAccountTransferPair(left, right, options.accounts)) {
          continue;
        }
        const score = budgetDuplicateTwinScore(left, right);
        if (score == null) continue;
        const owner = ibanOwnerAccountIdForPair(
          left,
          right,
          options.ibanOwnerAccountId ?? null,
        );
        const { keep, drop } = preferKeep(left, right, owner);
        candidates.push({
          kind,
          ownerKnown: kind === "same-account" || owner != null,
          keepId: keep.id,
          dropId: drop.id,
          keep,
          drop,
          score,
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const used = new Set<string>();
  const pairs: BudgetDuplicateFinderPair[] = [];
  for (const candidate of candidates) {
    if (used.has(candidate.keepId) || used.has(candidate.dropId)) continue;
    used.add(candidate.keepId);
    used.add(candidate.dropId);
    pairs.push(candidate);
  }
  return pairs;
}

/** Checkbox keys ticked on open: score-1 pairs with a known side to keep. */
export function defaultBudgetDuplicateSelection(
  pairs: readonly {
    keepId: string;
    dropId: string;
    score: number;
    kind: BudgetDuplicatePairKind;
    ownerKnown: boolean;
  }[],
): string[] {
  return pairs
    .filter(
      (pair) =>
        pair.score === 1 && (pair.kind === "same-account" || pair.ownerKnown),
    )
    .map((pair) => `${pair.keepId}:${pair.dropId}`);
}

/**
 * Bulk Apply removes the drop side. Cross-account twins are deleted, not moved.
 */
export function budgetDuplicateBulkApplyPlan(
  pairs: readonly { right: { id: string } }[],
): { deleteIds: string[] } {
  const deleteIds: string[] = [];
  const seen = new Set<string>();
  for (const pair of pairs) {
    const id = pair.right.id;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    deleteIds.push(id);
  }
  return { deleteIds };
}

export function countBudgetDuplicatesByAccount(
  pairs: readonly BudgetDuplicateFinderPair[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const pair of pairs) {
    for (const row of [pair.keep, pair.drop]) {
      const id = row.accountId?.trim();
      if (!id) continue;
      counts[id] = (counts[id] ?? 0) + 1;
    }
  }
  return counts;
}

export type BudgetDuplicateListItem = {
  id: string;
  date: string;
  amount: number;
  flow: "expense" | "income";
  payee: string;
  category: string;
  accountId: string | null;
  accountName: string | null;
  importNote: string | null;
  importHash: string | null;
  createdAt: string;
};

export type BudgetDuplicateListPair = {
  kind: BudgetDuplicatePairKind;
  ownerKnown: boolean;
  score: number;
  keepId: string;
  dropId: string;
  left: BudgetDuplicateListItem;
  right: BudgetDuplicateListItem;
};
