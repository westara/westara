import { bankAisImportHashesAreRelated } from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  type BankImportProductKind,
  bankImportProductKindsConflict,
} from "@/lib/captain/budget/bank-import-card-signal-shared";
import {
  buildReconcileDropImportHash,
  isReconcileDropImportHash,
  parseReconcileDropImportHash,
  resolveBudgetImportSourceKind,
} from "@/lib/captain/budget/budget-import-source-display-shared";

export {
  budgetTransactionShowsImportProvenance,
  isReconcileDropImportHash,
  RECONCILE_DROP_IMPORT_HASH_PREFIX,
} from "@/lib/captain/budget/budget-import-source-display-shared";

import {
  budgetActualsBookingPayeeText,
  budgetActualsIsSoftIdentityTwin,
  payeeBookingIdentifiers,
  payeeBookingIdentifiersConflict,
  payeeHasTokenOverlap,
} from "@/lib/captain/budget/budget-actuals-identity-shared";
import { budgetTransactionOccupiesImportSkipSlot } from "@/lib/captain/budget/budget-split-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";

export type BudgetReconcilePairKind = "import-manual" | "import-import";

/** One POST / one restore call. Actuals year-all can surface more than 100 twins. */
export const BUDGET_RECONCILE_MAX_PAIRS = 500;

/** Keep each accept request small enough for one Neon transaction. */
export const BUDGET_RECONCILE_ACCEPT_CHUNK = 80;

export type BudgetReconcilePair = {
  kind: BudgetReconcilePairKind;
  importedId: string;
  manualId: string;
  score: number;
  imported: BudgetTransactionRow;
  manual: BudgetTransactionRow;
};

export function pairBudgetReconcileKey(pair: BudgetReconcilePair): string {
  return `${pair.importedId}:${pair.manualId}`;
}

/** `imported` is the suggested keep; flip swaps keep/drop for the captain. */
export function orientedBudgetReconcilePair(
  pair: BudgetReconcilePair,
  flipped: boolean,
): {
  keep: BudgetTransactionRow;
  drop: BudgetTransactionRow;
  keepId: string;
  dropId: string;
} {
  if (flipped) {
    return {
      keep: pair.manual,
      drop: pair.imported,
      keepId: pair.manualId,
      dropId: pair.importedId,
    };
  }
  return {
    keep: pair.imported,
    drop: pair.manual,
    keepId: pair.importedId,
    dropId: pair.manualId,
  };
}

export function uniqueReconcilePairAccountIds(
  pairs: readonly BudgetReconcilePair[],
): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const pair of pairs) {
    for (const row of [pair.imported, pair.manual]) {
      const id = row.accountId?.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

/** True when the drop side is on `accountId` and the keep side is not. */
export function shouldFlipPairToKeepAccount(
  pair: BudgetReconcilePair,
  accountId: string,
): boolean {
  const id = accountId.trim();
  if (!id) return false;
  const keepHas = pair.imported.accountId?.trim() === id;
  const dropHas = pair.manual.accountId?.trim() === id;
  return dropHas && !keepHas;
}

const DATE_TOLERANCE_DAYS = 3;
const MIN_MATCH_SCORE = 0.62;
/** Past the shared Girocard shop line, into the clock time. */
const CSV_SLIP_NEEDLE_MIN = 40;
const CSV_SLIP_NEEDLE_AT = 72;
/** Bare digit runs shorter than an IBAN body are terminal or card ids. */
const SPECIFIC_DIGIT_REF_MIN = 12;

export function levenshteinDistance(a: string, b: string): number {
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  if (left === right) return 0;
  if (!left.length) return right.length;
  if (!right.length) return left.length;

  const matrix = Array.from({ length: left.length + 1 }, () =>
    Array<number>(right.length + 1).fill(0),
  );

  for (let i = 0; i <= left.length; i++) matrix[i][0] = i;
  for (let j = 0; j <= right.length; j++) matrix[0][j] = j;

  for (let i = 1; i <= left.length; i++) {
    for (let j = 1; j <= right.length; j++) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost,
      );
    }
  }

  return matrix[left.length][right.length];
}

export function payeeSimilarity(a: string, b: string): number {
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  if (!left && !right) return 1;
  if (!left || !right) return 0;
  const distance = levenshteinDistance(left, right);
  const maxLen = Math.max(left.length, right.length);
  return 1 - distance / maxLen;
}

function parseIsoDate(value: string): Date | null {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function daysBetweenDates(a: string, b: string): number | null {
  const left = parseIsoDate(a);
  const right = parseIsoDate(b);
  if (!left || !right) return null;
  return Math.abs(
    Math.round((left.getTime() - right.getTime()) / (1000 * 60 * 60 * 24)),
  );
}

export function reconcileMatchScore(
  imported: BudgetTransactionRow,
  manual: BudgetTransactionRow,
): number {
  if (imported.flow !== manual.flow) return 0;
  if (Math.abs(imported.amount - manual.amount) > 0.01) return 0;

  const dayDelta = daysBetweenDates(imported.date, manual.date);
  if (dayDelta == null || dayDelta > DATE_TOLERANCE_DAYS) return 0;

  if (
    payeeBookingIdentifiersConflict(
      budgetActualsBookingPayeeText(imported),
      budgetActualsBookingPayeeText(manual),
    )
  ) {
    return 0;
  }

  const payeeScore = payeeSimilarity(imported.payee, manual.payee);
  const dateScore = 1 - dayDelta / (DATE_TOLERANCE_DAYS + 1);
  return payeeScore * 0.55 + dateScore * 0.45;
}

export function isImportedBudgetTransaction(
  row: BudgetTransactionRow,
): boolean {
  if (!budgetTransactionOccupiesImportSkipSlot(row)) return false;
  const hash = row.importHash?.trim();
  if (!hash || row.cleared) return false;
  return !isReconcileDropImportHash(hash);
}

/** Pair ids minted by accept — used by undo/redo. */
/** Both sides of selected pairs — unique, so overlapping matches delete once. */
export function collectBudgetReconcilePairLineIds(
  pairs: readonly Pick<BudgetReconcilePair, "importedId" | "manualId">[],
): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const pair of pairs) {
    for (const id of [pair.importedId, pair.manualId]) {
      const trimmed = id.trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      ids.push(trimmed);
    }
  }
  return ids;
}

export function collectBudgetReconcilePairIds(
  rows: readonly { transferPairId?: string | null }[],
): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const id = row.transferPairId?.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
  }
  return ids;
}

/** Accept invert needs exactly one keep (uncleared) and N >= 1 drops (cleared) on one pair id. */
export function isValidReconcileRestoreGroup(
  rows: readonly { cleared: boolean }[],
): boolean {
  if (rows.length < 2) return false;
  return rows.filter((row) => !row.cleared).length === 1;
}

/**
 * Pair id for one accept. A keep that already heads a reconcile group (every
 * other row with its pair id is a hidden drop) keeps that id, so earlier
 * drops stay sound twins (1 keep + N drops). No id, or an id shared with a
 * visible row (transfer leg, split), mints a fresh one as before.
 * `dropHashId` seeds a synthetic drop hash; fresh on reuse so two drops of
 * one keep never share an import hash.
 */
export function resolveReconcileAcceptPairId(input: {
  keepId: string;
  keepPairId: string | null | undefined;
  /** Rows (any) that currently carry `keepPairId`. */
  pairRows: readonly { id: string; cleared: boolean | null }[];
  mint: () => string;
}): { pairId: string; dropHashId: string } {
  const keepPairId = input.keepPairId?.trim();
  const others = input.pairRows.filter((row) => row.id !== input.keepId);
  if (
    keepPairId &&
    others.length > 0 &&
    others.every((row) => row.cleared === true)
  ) {
    return { pairId: keepPairId, dropHashId: input.mint() };
  }
  const pairId = input.mint();
  return { pairId, dropHashId: pairId };
}

/** Slack between the keep and drop writes of one accept. */
const RECONCILE_KEEP_EDIT_SLACK_MS = 1000;

/**
 * Keep category to restore: from the earliest drop (by `updatedAt`) whose
 * synthetic hash recorded an Autopilot change. Null when none did.
 * Also null when the keep was written after its last drop (S3-6): a later
 * manual edit on the keep wins over the undo, it is never clobbered.
 */
export function reconcileRestoreKeepRevert(
  group: readonly {
    id: string;
    cleared: boolean;
    importHash: string | null;
    updatedAt: Date | null;
  }[],
): { category: string; flow: "income" | "expense" } | null {
  const drops = group
    .filter((row) => row.cleared)
    .sort(
      (a, b) =>
        (a.updatedAt?.getTime() ?? 0) - (b.updatedAt?.getTime() ?? 0) ||
        a.id.localeCompare(b.id),
    );
  const keep = group.find((row) => !row.cleared);
  const lastDropAt = drops.at(-1)?.updatedAt?.getTime();
  const keepAt = keep?.updatedAt?.getTime();
  if (
    keepAt != null &&
    lastDropAt != null &&
    keepAt > lastDropAt + RECONCILE_KEEP_EDIT_SLACK_MS
  ) {
    return null;
  }
  for (const drop of drops) {
    const meta = parseReconcileDropImportHash(drop.importHash);
    if (meta?.previousCategory && meta.previousFlow) {
      return { category: meta.previousCategory, flow: meta.previousFlow };
    }
  }
  return null;
}

/**
 * S2-5: the row being dropped may itself head an earlier reconcile group
 * (1 keep + N hidden drops). Overwriting its pair id would orphan those drops,
 * and a refless re-import could then insert a visible duplicate. Re-home the
 * earlier drops onto the new pair id so undo restores them too. Their
 * recorded Autopilot change belongs to the old keep: it is returned as
 * `dropRevert` (applied to the old keep as it is hidden) and stripped from
 * the re-homed hashes, so it is never applied to the new keep.
 * Null when the drop has no pair id, already uses the new one, or shares its
 * id with a visible row (transfer leg, split).
 */
export function resolveReconcileDropRehome(input: {
  dropId: string;
  dropPairId: string | null | undefined;
  newPairId: string;
  /** Rows (any) that currently carry `dropPairId`. */
  pairRows: readonly {
    id: string;
    cleared: boolean | null;
    importHash: string | null;
    updatedAt: Date | null;
  }[];
}): {
  rows: { id: string; importHash: string | null }[];
  dropRevert: { category: string; flow: "income" | "expense" } | null;
} | null {
  const dropPairId = input.dropPairId?.trim();
  if (!dropPairId || dropPairId === input.newPairId) return null;
  const others = input.pairRows.filter((row) => row.id !== input.dropId);
  if (others.length === 0 || !others.every((row) => row.cleared === true)) {
    return null;
  }
  // The row being dropped is the old keep; a later edit on it still wins.
  const oldKeep = input.pairRows.find((row) => row.id === input.dropId);
  const dropRevert = reconcileRestoreKeepRevert([
    ...others.map((row) => ({ ...row, cleared: true })),
    ...(oldKeep ? [{ ...oldKeep, cleared: false }] : []),
  ]);
  return {
    rows: others.map((row) => {
      const meta = parseReconcileDropImportHash(row.importHash);
      return {
        id: row.id,
        importHash: meta?.previousCategory
          ? buildReconcileDropImportHash(meta.pairId)
          : row.importHash,
      };
    }),
    dropRevert,
  };
}

export function hasDuplicateIds(ids: readonly string[]): boolean {
  return new Set(ids).size !== ids.length;
}

/**
 * Invert one accept twin. Drop: un-clear and strip a synthetic drop hash.
 * Keep: only drop the pair id (hash stays).
 */
export function buildBudgetReconcileRestoreUpdates(row: {
  cleared: boolean;
  importHash: string | null;
}): {
  cleared: boolean;
  transferPairId: null;
  importHash?: string | null;
} {
  if (row.cleared) {
    return {
      cleared: false,
      transferPairId: null,
      importHash: isReconcileDropImportHash(row.importHash)
        ? null
        : (row.importHash ?? null),
    };
  }
  return { cleared: row.cleared, transferPairId: null };
}

export function isManualUnclearedBudgetTransaction(
  row: BudgetTransactionRow,
): boolean {
  if (!budgetTransactionOccupiesImportSkipSlot(row)) return false;
  return !row.importHash?.trim() && !row.cleared;
}

/** Reconnect cousins (scoped vs legacy AIS hash) or the same vendor tx id. */
export const importHashesAreRelated = bankAisImportHashesAreRelated;

/**
 * `bankcsv:` + date + signed amount + booking text.
 * The saved Empfänger is often only the headline (`REWE SAGT DANKE`).
 */
function bankCsvHashBookingText(
  importHash: string | null | undefined,
): string | null {
  const hash = importHash?.trim() ?? "";
  if (!hash.startsWith("bankcsv:")) return null;
  const body = hash.slice("bankcsv:".length);
  const first = body.indexOf("|");
  if (first < 0) return null;
  const second = body.indexOf("|", first + 1);
  if (second < 0) return null;
  const desc = body.slice(second + 1).trim();
  return desc.length > 0 ? desc : null;
}

/** Legacy hash text, or payee/bankPayee when a ref key carries no booking text. */
function bankCsvFileSlipText(row: BudgetTransactionRow): string | null {
  const fromHash = bankCsvHashBookingText(row.importHash);
  if (fromHash) return fromHash;
  const hash = row.importHash?.trim() ?? "";
  if (!hash.startsWith("bankcsv:")) return null;
  const text = budgetActualsBookingPayeeText(row).trim();
  return text.length > 0 ? text : null;
}

function normalizedBookingBlob(value: string): string {
  return foldEuropeanLetters(value).replace(/\s+/g, " ").trim();
}

/** Prefix through the slip clock, or the whole short text. */
function csvSlipNeedle(slip: string): string | null {
  const blob = normalizedBookingBlob(slip);
  if (blob.length < CSV_SLIP_NEEDLE_MIN) return null;
  if (blob.length >= CSV_SLIP_NEEDLE_AT)
    return blob.slice(0, CSV_SLIP_NEEDLE_AT);
  return blob;
}

function specificBookingRefOverlap(a: string, b: string): boolean {
  if (payeeBookingIdentifiersConflict(a, b)) return false;
  const right = new Set(payeeBookingIdentifiers(b).refs);
  return payeeBookingIdentifiers(a).refs.some((ref) => {
    if (!right.has(ref)) return false;
    if (!ref.startsWith("n:")) return true;
    return ref.length - 2 >= SPECIFIC_DIGIT_REF_MIN;
  });
}

/**
 * Statement file vs Holen of one card payment.
 * The file hash still has the POS slip; Holen puts that slip under the
 * merchant name. Same shop word is not enough.
 */
function csvBankSlipTwin(
  left: BudgetTransactionRow,
  right: BudgetTransactionRow,
): boolean {
  const leftSlip = bankCsvFileSlipText(left);
  const rightSlip = bankCsvFileSlipText(right);
  if (Boolean(leftSlip) === Boolean(rightSlip)) return false;
  const csvIsLeft = Boolean(leftSlip);
  const otherKind = resolveBudgetImportSourceKind(
    csvIsLeft ? right.importHash : left.importHash,
  );
  if (otherKind !== "bank") return false;
  if (!budgetActualsIsSoftIdentityTwin(left, right)) return false;
  const slip = (csvIsLeft ? leftSlip : rightSlip) ?? "";
  const otherText = budgetActualsBookingPayeeText(csvIsLeft ? right : left);
  if (payeeBookingIdentifiersConflict(slip, otherText)) return false;
  const needle = csvSlipNeedle(slip);
  if (needle && normalizedBookingBlob(otherText).includes(needle)) return true;
  return specificBookingRefOverlap(slip, otherText);
}

function importSourceRank(row: BudgetTransactionRow): number {
  const kind = resolveBudgetImportSourceKind(row.importHash);
  if (kind === "bank") return 3;
  if (kind === "csv") return 2;
  if (kind === "import") return 1;
  return 0;
}

/** Optional account tails for cross-account copy detection. Unknown is not a match. */
export type BudgetReconcileMatchContext = {
  accountIbanLast4ById?: ReadonlyMap<string, string | null>;
  /**
   * Card or Giro per account (account type / product name). A VR card and its
   * Giro share the last-4; known different kinds are two bank accounts (S2-8).
   */
  accountProductKindById?: ReadonlyMap<string, BankImportProductKind | null>;
};

/** Server → client account hints for the reconcile badge. Tails and kinds only, never an IBAN. */
export type BudgetReconcileAccountHints = {
  ibanLast4ById: Readonly<Record<string, string | null>>;
  productKindById: Readonly<Record<string, BankImportProductKind | null>>;
};

export function budgetReconcileContextFromHints(
  hints: BudgetReconcileAccountHints | null | undefined,
): BudgetReconcileMatchContext | undefined {
  if (!hints) return undefined;
  return {
    accountIbanLast4ById: new Map(Object.entries(hints.ibanLast4ById)),
    accountProductKindById: new Map(Object.entries(hints.productKindById)),
  };
}

function reconcileAccountId(row: BudgetTransactionRow): string | null {
  const id = row.accountId?.trim();
  return id ? id : null;
}

function normalizedIbanLast4(value: string | null | undefined): string | null {
  const token = (value ?? "").replace(/\s+/g, "").toUpperCase();
  return /^[A-Z0-9]{4}$/.test(token) ? token : null;
}

function accountsShareIbanLast4(
  leftId: string | null,
  rightId: string | null,
  byId: ReadonlyMap<string, string | null> | undefined,
): boolean {
  if (!byId || !leftId || !rightId) return false;
  if (!byId.has(leftId) || !byId.has(rightId)) return false;
  const left = normalizedIbanLast4(byId.get(leftId));
  const right = normalizedIbanLast4(byId.get(rightId));
  return Boolean(left && right && left === right);
}

function accountKindsConflict(
  leftId: string | null,
  rightId: string | null,
  byId: ReadonlyMap<string, BankImportProductKind | null> | undefined,
): boolean {
  if (!byId || !leftId || !rightId) return false;
  return bankImportProductKindsConflict(byId.get(leftId), byId.get(rightId));
}

/**
 * Same account keeps the old score. Two account records may still be one
 * bank account when they share an IBAN last-4 (not a card and a Giro), a specific booking ref, or
 * related AIS hashes. A missing last-4 is not that match.
 */
function crossAccountImportCopyAllowed(
  left: BudgetTransactionRow,
  right: BudgetTransactionRow,
  textLeft: string,
  textRight: string,
  context?: BudgetReconcileMatchContext,
): boolean {
  const leftId = reconcileAccountId(left);
  const rightId = reconcileAccountId(right);
  if (leftId === rightId) return true;
  if (
    accountsShareIbanLast4(leftId, rightId, context?.accountIbanLast4ById) &&
    !accountKindsConflict(leftId, rightId, context?.accountProductKindById)
  ) {
    return true;
  }
  if (specificBookingRefOverlap(textLeft, textRight)) return true;
  return importHashesAreRelated(left.importHash, right.importHash);
}

/** Prefer live Open Banking, then a more specific hash, then a linked account. */
export function preferImportedTwin(
  left: BudgetTransactionRow,
  right: BudgetTransactionRow,
): { keep: BudgetTransactionRow; drop: BudgetTransactionRow } {
  const rank = importSourceRank(left) - importSourceRank(right);
  if (rank !== 0) {
    return rank > 0 ? { keep: left, drop: right } : { keep: right, drop: left };
  }
  const spec =
    (left.importHash?.split(":").length ?? 0) -
    (right.importHash?.split(":").length ?? 0);
  if (spec !== 0) {
    return spec > 0 ? { keep: left, drop: right } : { keep: right, drop: left };
  }
  const accLeft = Boolean(left.accountId?.trim());
  const accRight = Boolean(right.accountId?.trim());
  if (accLeft !== accRight) {
    return accLeft ? { keep: left, drop: right } : { keep: right, drop: left };
  }
  return left.createdAt >= right.createdAt
    ? { keep: left, drop: right }
    : { keep: right, drop: left };
}

export function importImportMatchScore(
  left: BudgetTransactionRow,
  right: BudgetTransactionRow,
  context?: BudgetReconcileMatchContext,
): number {
  if (left.id === right.id) return 0;
  if (!left.importHash?.trim() || !right.importHash?.trim()) return 0;
  if (left.importHash.trim() === right.importHash.trim()) return 0;
  if (importHashesAreRelated(left.importHash, right.importHash)) return 1;
  const textLeft = budgetActualsBookingPayeeText(left);
  const textRight = budgetActualsBookingPayeeText(right);
  if (payeeBookingIdentifiersConflict(textLeft, textRight)) return 0;
  const kindLeft = resolveBudgetImportSourceKind(left.importHash);
  const kindRight = resolveBudgetImportSourceKind(right.importHash);
  if (
    kindLeft === "bank" &&
    kindRight === "bank" &&
    budgetActualsIsSoftIdentityTwin(left, right) &&
    payeeHasTokenOverlap(textLeft, textRight)
  ) {
    return 1;
  }
  if (csvBankSlipTwin(left, right)) return 1;
  const content = reconcileMatchScore(left, right);
  if (content < MIN_MATCH_SCORE) return 0;
  const copyAllowed = crossAccountImportCopyAllowed(
    left,
    right,
    textLeft,
    textRight,
    context,
  );
  if (kindLeft && kindRight && kindLeft !== kindRight) {
    return copyAllowed ? content : 0;
  }
  // Same channel, no shared account: only near-identical payee on the same day.
  if (kindLeft === "bank" && kindRight === "bank") {
    const dayDelta = daysBetweenDates(left.date, right.date);
    const payeeScore = payeeSimilarity(left.payee, right.payee);
    if (dayDelta === 0 && payeeScore >= 0.9) return copyAllowed ? content : 0;
  }
  return 0;
}

function takeGreedyPairs(
  candidates: BudgetReconcilePair[],
): BudgetReconcilePair[] {
  candidates.sort((a, b) => b.score - a.score);
  const used = new Set<string>();
  const pairs: BudgetReconcilePair[] = [];
  for (const candidate of candidates) {
    if (used.has(candidate.importedId) || used.has(candidate.manualId)) {
      continue;
    }
    used.add(candidate.importedId);
    used.add(candidate.manualId);
    pairs.push(candidate);
  }
  return pairs;
}

/** Greedy one-to-one pairing — import↔manual first, then import↔import twins. */
export function buildBudgetReconcilePairs(
  rows: BudgetTransactionRow[],
  context?: BudgetReconcileMatchContext,
): BudgetReconcilePair[] {
  const imported = rows.filter(isImportedBudgetTransaction);
  const manual = rows.filter(isManualUnclearedBudgetTransaction);
  const importManual: BudgetReconcilePair[] = [];

  for (const imp of imported) {
    for (const man of manual) {
      const score = reconcileMatchScore(imp, man);
      if (score >= MIN_MATCH_SCORE) {
        importManual.push({
          kind: "import-manual",
          importedId: imp.id,
          manualId: man.id,
          score,
          imported: imp,
          manual: man,
        });
      }
    }
  }

  const importManualPairs = takeGreedyPairs(importManual);
  const taken = new Set(
    importManualPairs.flatMap((pair) => [pair.importedId, pair.manualId]),
  );
  const leftover = imported.filter((row) => !taken.has(row.id));
  const importImport: BudgetReconcilePair[] = [];

  for (let i = 0; i < leftover.length; i += 1) {
    for (let j = i + 1; j < leftover.length; j += 1) {
      const left = leftover[i];
      const right = leftover[j];
      if (!left || !right) continue;
      const score = importImportMatchScore(left, right, context);
      if (score < MIN_MATCH_SCORE) continue;
      const { keep, drop } = preferImportedTwin(left, right);
      importImport.push({
        kind: "import-import",
        importedId: keep.id,
        manualId: drop.id,
        score,
        imported: keep,
        manual: drop,
      });
    }
  }

  return [...importManualPairs, ...takeGreedyPairs(importImport)];
}

export function countUnclearedImported(rows: BudgetTransactionRow[]): number {
  return rows.filter(isImportedBudgetTransaction).length;
}

/**
 * Lines whose Westara account is missing or no longer exists — typical after
 * rematch, disconnect, or a deleted cash container. Not the same as a
 * duplicate pair (manual + import).
 * Pass `liveAccountIds: null` before accounts have loaded — only null-account
 * rows are listed so the panel does not flash empty.
 */
export function isOrphanBudgetTransaction(
  row: BudgetTransactionRow,
  liveAccountIds: ReadonlySet<string> | null,
): boolean {
  const accountId = row.accountId?.trim();
  if (!accountId) return true;
  if (liveAccountIds == null) return false;
  return !liveAccountIds.has(accountId);
}

export function listOrphanBudgetTransactions(
  rows: readonly BudgetTransactionRow[],
  liveAccountIds: ReadonlySet<string> | null,
): BudgetTransactionRow[] {
  return rows.filter((row) => isOrphanBudgetTransaction(row, liveAccountIds));
}

/** Server-side guard: imported uncleared row + manual uncleared row with match score. */
export function isValidBudgetReconcileAcceptPair(
  imported: BudgetTransactionRow,
  manual: BudgetTransactionRow,
): boolean {
  if (imported.id === manual.id) return false;
  if (!isImportedBudgetTransaction(imported)) return false;
  if (!isManualUnclearedBudgetTransaction(manual)) return false;
  return reconcileMatchScore(imported, manual) >= MIN_MATCH_SCORE;
}

/** Keep = preferred import, drop = twin import. Both still uncleared. */
export function isValidImportImportAcceptPair(
  keep: BudgetTransactionRow,
  drop: BudgetTransactionRow,
  context?: BudgetReconcileMatchContext,
): boolean {
  if (keep.id === drop.id) return false;
  if (!isImportedBudgetTransaction(keep)) return false;
  if (!isImportedBudgetTransaction(drop)) return false;
  return importImportMatchScore(keep, drop, context) >= MIN_MATCH_SCORE;
}

export function resolveBudgetReconcileAcceptKind(
  keep: BudgetTransactionRow,
  drop: BudgetTransactionRow,
  context?: BudgetReconcileMatchContext,
): BudgetReconcilePairKind | null {
  if (isValidImportImportAcceptPair(keep, drop, context)) {
    return "import-import";
  }
  if (
    isValidBudgetReconcileAcceptPair(keep, drop) ||
    isValidBudgetReconcileAcceptPair(drop, keep)
  ) {
    return "import-manual";
  }
  return null;
}
