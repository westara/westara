/**
 * Pure account-merge planner. No DB, no secrets.
 * Dedup is exact cents, |date| ≤ 2 days, bank text, then greedy one-to-one.
 * A tie is ambiguous and is never auto-decided.
 */

import {
  budgetActualsPayeesLookLikeSameBooking,
  payeeBookingIdentifiersConflict,
} from "@/lib/captain/budget/budget-actuals-identity-shared";

export const ACCOUNT_MERGE_RESTORE_DAYS = 30;
export const ACCOUNT_MERGE_DATE_LAG_DAYS = 2;
export const ACCOUNT_MERGE_WINDOW_PAD_DAYS = 3;

/** Marker on a fallback vendor id that collided inside one pull. */
export const ACCOUNT_MERGE_UNSTABLE_ID_MARK = "~unstable";

export function accountMergeAdvisoryLockKey(userId: string): string {
  return `account-merge:${userId}`;
}

/** Both rows belong to the ledger user id passed in. A different member is refused. */
export function accountMergeActorsOwnBoth(
  actorUserId: string,
  keepUserId: string,
  dropUserId: string,
): boolean {
  return (
    actorUserId.length > 0 &&
    actorUserId === keepUserId &&
    actorUserId === dropUserId
  );
}

const ACCOUNT_MERGE_SNAPSHOT_OMIT =
  /iban|secret|token|password|notes|holder|owner|external|zpub|xpub/i;

/** Account row for the undo batch. Credential and note fields stay out. */
export function accountMergePublicSnapshot(
  row: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (ACCOUNT_MERGE_SNAPSHOT_OMIT.test(key)) continue;
    out[key] = value instanceof Date ? value.toISOString() : value;
  }
  return out;
}

export function accountMergeRowIdentityUnstable(
  importHash: string | null | undefined,
): boolean {
  return Boolean(importHash?.includes(ACCOUNT_MERGE_UNSTABLE_ID_MARK));
}

export type AccountMergeKind =
  | "cash"
  | "savings"
  | "card"
  | "loan"
  | "membership"
  | "depot"
  | "other";

export type AccountMergeAccount = {
  id: string;
  userId: string;
  name: string;
  accountType: string;
  nativeCurrency: string;
  createdAt: string;
  iban?: string | null;
  ibanLast4?: string | null;
  /** Product label from the bank link. Empty on a manual or CSV row. */
  productKind?: string | null;
  hasLiveLink?: boolean;
  /**
   * A broker or wallet sync (IBKR, eToro, wealthAPI, BTC watch) writes to this
   * account. Those links are not repointed, so the merge is refused.
   */
  hasNonAisSource?: boolean;
  /**
   * Accounts that `listAisDuplicateAccountSiblings` pairs with this one (same
   * full trusted IBAN, other bank login, overlapping product kind).
   */
  aisTwinIds?: readonly string[];
};

export type AccountMergeBooking = {
  id: string;
  accountId: string;
  /** Booked date `YYYY-MM-DD`. Pending rows never pair. */
  date: string;
  /** Exact signed cents. Never fuzzy. */
  amountCents: number;
  payee: string;
  bankPayee?: string | null;
  category: string;
  /** Captain set this category (not the rule result). */
  categoryUserSet?: boolean;
  /** Category a rule would write. Differs from `category` → user-set. */
  ruleCategory?: string | null;
  notes?: string | null;
  contractId?: string | null;
  importHash?: string | null;
  splitRole?: "identity" | "leg" | null;
  splitParentId?: string | null;
  receiptMatchIds?: readonly string[];
  merken?: boolean;
  transferPairId?: string | null;
  cleared?: boolean;
  /** Copy from the connection that is live now. */
  liveProvider?: boolean;
  /** Fallback vendor id was not unique. Never auto-pair. */
  identityAmbiguous?: boolean;
  pending?: boolean;
};

export type AccountMergeStatement = {
  id: string;
  accountId: string;
  periodEnd: string | null;
  closingCents: number | null;
};

export type AccountMergeLinks = {
  statements?: readonly AccountMergeStatement[];
  rules?: readonly { id: string; destinationAccountId: string | null }[];
  contracts?: readonly { id: string; paymentAccountId: string | null }[];
  connections?: readonly {
    id: string;
    accountId: string | null;
    status?: string | null;
    live?: boolean;
  }[];
  linkedLoans?: readonly {
    accountId: string;
    linkedLoanAccountId: string | null;
  }[];
};

export type AccountMergeCarry = {
  category: string | null;
  notes: string | null;
  contractId: string | null;
  receiptMatchIds: string[];
  splitLegIds: string[];
};

export type AccountMergePair = {
  survivorId: string;
  loserId: string;
  carry: AccountMergeCarry;
};

export type AccountMergeAmbiguous = {
  reason: "tie" | "unstable_identity" | "survivor_tie";
  amountCents: number;
  rowIds: string[];
};

export type AccountMergeRefs = {
  statements: string[];
  rules: string[];
  contracts: string[];
  connections: string[];
  linkedLoans: string[];
  receipts: string[];
  reconcilePairs: string[];
};

export type AccountMergeBalanceSource = {
  accountId: string;
  statementId: string | null;
  amountCents: number | null;
  asOf: string | null;
};

export type AccountMergeWindow = {
  start: string;
  end: string;
  days: number;
};

export type AccountMergeReconciliation = {
  beforeKeepCents: number;
  beforeDropCents: number;
  keptCents: number;
  movedCents: number;
  droppedCents: number;
  afterKeepCents: number;
  holds: boolean;
};

export type AccountMergeRefusal =
  | "same_account"
  | "owner"
  | "currency"
  | "kind"
  | "iban"
  | "product"
  | "linked";

export type AccountMergePlan = {
  ok: boolean;
  reason: AccountMergeRefusal | null;
  pairs: AccountMergePair[];
  moves: string[];
  ambiguous: AccountMergeAmbiguous[];
  refs: AccountMergeRefs;
  balanceSource: AccountMergeBalanceSource | null;
  window: AccountMergeWindow | null;
  reconciliation: AccountMergeReconciliation;
};

export type AccountMergeResolution = "keep_both" | "drop_incoming";

const EMPTY_REFS: AccountMergeRefs = {
  statements: [],
  rules: [],
  contracts: [],
  connections: [],
  linkedLoans: [],
  receipts: [],
  reconcilePairs: [],
};

function emptyReconciliation(): AccountMergeReconciliation {
  return {
    beforeKeepCents: 0,
    beforeDropCents: 0,
    keptCents: 0,
    movedCents: 0,
    droppedCents: 0,
    afterKeepCents: 0,
    holds: true,
  };
}

function refused(reason: AccountMergeRefusal): AccountMergePlan {
  return {
    ok: false,
    reason,
    pairs: [],
    moves: [],
    ambiguous: [],
    refs: EMPTY_REFS,
    balanceSource: null,
    window: null,
    reconciliation: emptyReconciliation(),
  };
}

function parseIso(iso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [year, month, day] = iso.split("-").map(Number);
  if (!year || !month || !day) return null;
  return Date.UTC(year, month - 1, day);
}

function formatIso(ms: number): string {
  const date = new Date(ms);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function accountMergeAddDays(iso: string, days: number): string {
  const ms = parseIso(iso);
  if (ms == null) return iso;
  return formatIso(ms + days * 86_400_000);
}

export function accountMergeDayDiff(a: string, b: string): number | null {
  const left = parseIso(a);
  const right = parseIso(b);
  if (left == null || right == null) return null;
  return Math.round(Math.abs(left - right) / 86_400_000);
}

function compactIban(value: string | null | undefined): string | null {
  const compact = value?.replace(/\s+/g, "").toUpperCase() ?? "";
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{8,30}$/.test(compact)) return null;
  return compact;
}

function currencyCode(value: string | null | undefined): string | null {
  const code = value?.trim().toUpperCase() ?? "";
  return /^[A-Z]{3}$/.test(code) ? code : null;
}

function productKey(value: string | null | undefined): string {
  return value?.trim().toLowerCase() ?? "";
}

export function accountMergeKindOf(account: {
  accountType: string;
  productKind?: string | null;
}): AccountMergeKind {
  const product = productKey(account.productKind);
  if (product === "card" || product === "kreditkarte" || product === "credit") {
    return "card";
  }
  if (product === "loan" || product === "kredit" || product === "creditloan") {
    return "loan";
  }
  if (product === "membership" || product === "mitgliedschaft") {
    return "membership";
  }
  if (product === "depot") return "depot";
  if (
    product === "savings" ||
    product === "tagesgeld" ||
    product === "sparkonto" ||
    product === "bausparen" ||
    product === "term" ||
    product === "termineinlage"
  ) {
    return "savings";
  }
  if (account.accountType === "bank_portfolio") return "depot";
  if (account.accountType === "loan") return "loan";
  if (account.accountType === "membership") return "membership";
  if (account.accountType === "credit_card") return "card";
  if (account.accountType === "bank_cash") return "cash";
  return "other";
}

export function accountMergeKindsCompatible(
  left: AccountMergeKind,
  right: AccountMergeKind,
): boolean {
  return (
    (left === "cash" && right === "cash") ||
    (left === "savings" && right === "savings")
  );
}

export function accountMergeDefaultKeepId(
  left: AccountMergeAccount,
  right: AccountMergeAccount,
): string {
  const leftAt = Date.parse(left.createdAt);
  const rightAt = Date.parse(right.createdAt);
  if (
    Number.isFinite(leftAt) &&
    Number.isFinite(rightAt) &&
    leftAt !== rightAt
  ) {
    return leftAt < rightAt ? left.id : right.id;
  }
  return left.createdAt <= right.createdAt ? left.id : right.id;
}

function bookingText(row: AccountMergeBooking): string {
  return (row.bankPayee?.trim() || row.payee || "").trim();
}

function categoryIsUserSet(row: AccountMergeBooking): boolean {
  if (row.categoryUserSet) return true;
  const rule = row.ruleCategory?.trim();
  if (!rule) return false;
  return rule !== row.category.trim();
}

function touchScore(row: AccountMergeBooking): number {
  let score = 0;
  if (categoryIsUserSet(row)) score += 1;
  if (row.notes?.trim()) score += 1;
  if (row.contractId?.trim()) score += 1;
  if (row.splitRole === "identity") score += 1;
  if ((row.receiptMatchIds?.length ?? 0) > 0) score += 1;
  if (row.merken) score += 1;
  return score;
}

function textsCompatible(left: string, right: string): boolean {
  if (payeeBookingIdentifiersConflict(left, right)) return false;
  if (!left || !right) return true;
  return budgetActualsPayeesLookLikeSameBooking(left, right);
}

function pairScore(
  left: AccountMergeBooking,
  right: AccountMergeBooking,
): number {
  const textLeft = bookingText(left);
  const textRight = bookingText(right);
  if (!textsCompatible(textLeft, textRight)) return 0;
  const lag = accountMergeDayDiff(left.date, right.date);
  if (lag == null || lag > ACCOUNT_MERGE_DATE_LAG_DAYS) return 0;
  let score = 100 - lag * 20;
  if (
    textLeft &&
    textRight &&
    budgetActualsPayeesLookLikeSameBooking(textLeft, textRight)
  ) {
    score += 30;
  }
  return score;
}

function inWindow(date: string, window: AccountMergeWindow): boolean {
  return date >= window.start && date <= window.end;
}

function windowFromRanges(
  keepDates: readonly string[],
  dropDates: readonly string[],
): AccountMergeWindow | null {
  if (keepDates.length === 0 || dropDates.length === 0) return null;
  const keepSorted = [...keepDates].sort();
  const dropSorted = [...dropDates].sort();
  const keepMin = keepSorted[0];
  const keepMax = keepSorted.at(-1);
  const dropMin = dropSorted[0];
  const dropMax = dropSorted.at(-1);
  if (!keepMin || !keepMax || !dropMin || !dropMax) return null;
  const pad = ACCOUNT_MERGE_WINDOW_PAD_DAYS;
  const keepStart = accountMergeAddDays(keepMin, -pad);
  const keepEnd = accountMergeAddDays(keepMax, pad);
  const dropStart = accountMergeAddDays(dropMin, -pad);
  const dropEnd = accountMergeAddDays(dropMax, pad);
  const start = keepStart > dropStart ? keepStart : dropStart;
  const end = keepEnd < dropEnd ? keepEnd : dropEnd;
  if (start > end) return null;
  return { start, end, days: (accountMergeDayDiff(start, end) ?? 0) + 1 };
}

type Candidate = {
  keepId: string;
  dropId: string;
  score: number;
};

function survivorChoice(
  keepRow: AccountMergeBooking,
  dropRow: AccountMergeBooking,
): { survivorId: string; loserId: string } | null {
  const keepTouch = touchScore(keepRow);
  const dropTouch = touchScore(dropRow);
  if (keepTouch !== dropTouch) {
    return keepTouch > dropTouch
      ? { survivorId: keepRow.id, loserId: dropRow.id }
      : { survivorId: dropRow.id, loserId: keepRow.id };
  }
  if (keepTouch > 0) return null;
  const keepLive = keepRow.liveProvider === true;
  const dropLive = dropRow.liveProvider === true;
  if (keepLive !== dropLive) {
    return keepLive
      ? { survivorId: keepRow.id, loserId: dropRow.id }
      : { survivorId: dropRow.id, loserId: keepRow.id };
  }
  return null;
}

function carryFrom(
  survivor: AccountMergeBooking,
  loser: AccountMergeBooking,
  legsByParent: ReadonlyMap<string, readonly string[]>,
): AccountMergeCarry {
  return {
    category:
      categoryIsUserSet(loser) && !categoryIsUserSet(survivor)
        ? loser.category
        : null,
    notes:
      !survivor.notes?.trim() && loser.notes?.trim()
        ? loser.notes.trim()
        : null,
    contractId:
      !survivor.contractId?.trim() && loser.contractId?.trim()
        ? loser.contractId
        : null,
    receiptMatchIds: [...(loser.receiptMatchIds ?? [])],
    splitLegIds: [...(legsByParent.get(loser.id) ?? [])],
  };
}

function latestStatement(
  statements: readonly AccountMergeStatement[],
  accountId: string,
): AccountMergeStatement | null {
  const rows = statements.filter((row) => row.accountId === accountId);
  rows.sort((a, b) => (b.periodEnd ?? "").localeCompare(a.periodEnd ?? ""));
  return rows[0] ?? null;
}

function balanceSourceFor(
  keep: AccountMergeAccount,
  drop: AccountMergeAccount,
  links: AccountMergeLinks,
): AccountMergeBalanceSource {
  const liveId = drop.hasLiveLink && !keep.hasLiveLink ? drop.id : keep.id;
  const statement = latestStatement(links.statements ?? [], liveId);
  return {
    accountId: liveId,
    statementId: statement?.id ?? null,
    amountCents: statement?.closingCents ?? null,
    asOf: statement?.periodEnd ?? null,
  };
}

function refsFor(
  dropId: string,
  links: AccountMergeLinks,
  pairs: readonly AccountMergePair[],
  rows: readonly AccountMergeBooking[],
): AccountMergeRefs {
  const loserIds = new Set(pairs.map((pair) => pair.loserId));
  const receipts = new Set<string>();
  const reconcile = new Set<string>();
  for (const row of rows) {
    if (!loserIds.has(row.id)) continue;
    for (const id of row.receiptMatchIds ?? []) receipts.add(id);
    if (row.transferPairId) reconcile.add(row.id);
  }
  for (const row of rows) {
    if (row.transferPairId && loserIds.has(row.transferPairId)) {
      reconcile.add(row.id);
    }
  }
  return {
    statements: (links.statements ?? [])
      .filter((row) => row.accountId === dropId)
      .map((row) => row.id),
    rules: (links.rules ?? [])
      .filter((row) => row.destinationAccountId === dropId)
      .map((row) => row.id),
    contracts: (links.contracts ?? [])
      .filter((row) => row.paymentAccountId === dropId)
      .map((row) => row.id),
    connections: (links.connections ?? [])
      .filter((row) => row.accountId === dropId)
      .map((row) => row.id),
    linkedLoans: (links.linkedLoans ?? [])
      .filter((row) => row.linkedLoanAccountId === dropId)
      .map((row) => row.accountId),
    receipts: [...receipts],
    reconcilePairs: [...reconcile],
  };
}

function sumCents(
  rows: readonly AccountMergeBooking[],
  ids: ReadonlySet<string>,
): number {
  let total = 0;
  for (const row of rows) {
    if (ids.has(row.id)) total += row.amountCents;
  }
  return total;
}

export function planAccountMerge(
  keep: AccountMergeAccount,
  drop: AccountMergeAccount,
  rows: readonly AccountMergeBooking[],
  links: AccountMergeLinks = {},
): AccountMergePlan {
  if (keep.id === drop.id) return refused("same_account");
  if (keep.userId !== drop.userId) return refused("owner");
  if (keep.hasNonAisSource || drop.hasNonAisSource) return refused("linked");
  const keepCurrency = currencyCode(keep.nativeCurrency);
  const dropCurrency = currencyCode(drop.nativeCurrency);
  if (keepCurrency && dropCurrency && keepCurrency !== dropCurrency) {
    return refused("currency");
  }
  const keepKind = accountMergeKindOf(keep);
  const dropKind = accountMergeKindOf(drop);
  if (!accountMergeKindsCompatible(keepKind, dropKind)) return refused("kind");
  const keepIban = compactIban(keep.iban);
  const dropIban = compactIban(drop.iban);
  if (keepIban && dropIban && keepIban !== dropIban) return refused("iban");
  // Two live bank links: only a real duplicate (provider switch, second
  // login) qualifies. A manual or CSV twin needs no IBAN match.
  if (
    keep.hasLiveLink &&
    drop.hasLiveLink &&
    !(keep.aisTwinIds ?? []).includes(drop.id) &&
    !(drop.aisTwinIds ?? []).includes(keep.id)
  ) {
    return refused("iban");
  }
  const keepProduct = productKey(keep.productKind);
  const dropProduct = productKey(drop.productKind);
  if (keepProduct && dropProduct && keepProduct !== dropProduct) {
    return refused("product");
  }

  const byId = new Map(rows.map((row) => [row.id, row]));
  const legsByParent = new Map<string, string[]>();
  for (const row of rows) {
    if (row.splitRole !== "leg" || !row.splitParentId) continue;
    const list = legsByParent.get(row.splitParentId) ?? [];
    list.push(row.id);
    legsByParent.set(row.splitParentId, list);
  }

  const universe = rows.filter(
    (row) =>
      (row.accountId === keep.id || row.accountId === drop.id) &&
      row.splitRole !== "leg",
  );
  const keepRows = universe.filter((row) => row.accountId === keep.id);
  const dropRows = universe.filter((row) => row.accountId === drop.id);

  const ambiguousIds = new Set<string>();
  const ambiguousGroups: AccountMergeAmbiguous[] = [];
  function addAmbiguous(
    reason: AccountMergeAmbiguous["reason"],
    amountCents: number,
    ids: readonly string[],
  ) {
    const fresh = [...new Set(ids)].filter((id) => !ambiguousIds.has(id));
    if (fresh.length === 0) return;
    for (const id of fresh) ambiguousIds.add(id);
    ambiguousGroups.push({ reason, amountCents, rowIds: fresh });
  }

  for (const row of universe) {
    if (row.pending) continue;
    if (
      row.identityAmbiguous ||
      accountMergeRowIdentityUnstable(row.importHash)
    ) {
      addAmbiguous("unstable_identity", row.amountCents, [row.id]);
    }
  }

  const pairable = (row: AccountMergeBooking) =>
    !row.pending && !ambiguousIds.has(row.id);

  const window = windowFromRanges(
    keepRows.filter(pairable).map((row) => row.date),
    dropRows.filter(pairable).map((row) => row.date),
  );

  const pairs: AccountMergePair[] = [];
  const paired = new Set<string>();

  if (window) {
    const buckets = new Map<number, AccountMergeBooking[]>();
    for (const row of universe) {
      if (!pairable(row) || !inWindow(row.date, window)) continue;
      const list = buckets.get(row.amountCents) ?? [];
      list.push(row);
      buckets.set(row.amountCents, list);
    }

    for (const [amountCents, bucket] of buckets) {
      const keepSide = bucket.filter((row) => row.accountId === keep.id);
      const dropSide = bucket.filter((row) => row.accountId === drop.id);
      const candidates: Candidate[] = [];
      for (const left of keepSide) {
        for (const right of dropSide) {
          const score = pairScore(left, right);
          if (score <= 0) continue;
          candidates.push({ keepId: left.id, dropId: right.id, score });
        }
      }

      const blocked = new Set<string>();
      const involved = new Set(
        candidates.flatMap((item) => [item.keepId, item.dropId]),
      );
      for (const id of involved) {
        const mine = candidates.filter(
          (item) => item.keepId === id || item.dropId === id,
        );
        const best = mine.reduce((max, item) => Math.max(max, item.score), 0);
        const ties = mine.filter((item) => item.score === best);
        if (ties.length > 1) {
          for (const tie of ties) {
            blocked.add(tie.keepId);
            blocked.add(tie.dropId);
          }
        }
      }
      if (blocked.size > 0) {
        addAmbiguous("tie", amountCents, [...blocked]);
      }

      const open = candidates
        .filter(
          (item) => !blocked.has(item.keepId) && !blocked.has(item.dropId),
        )
        .sort(
          (a, b) =>
            b.score - a.score ||
            a.keepId.localeCompare(b.keepId) ||
            a.dropId.localeCompare(b.dropId),
        );

      const used = new Set<string>();
      for (const candidate of open) {
        if (used.has(candidate.keepId) || used.has(candidate.dropId)) continue;
        const keepRow = byId.get(candidate.keepId);
        const dropRow = byId.get(candidate.dropId);
        if (!keepRow || !dropRow) continue;
        const choice = survivorChoice(keepRow, dropRow);
        if (!choice) {
          addAmbiguous("survivor_tie", amountCents, [keepRow.id, dropRow.id]);
          used.add(keepRow.id);
          used.add(dropRow.id);
          continue;
        }
        const survivor = byId.get(choice.survivorId);
        const loser = byId.get(choice.loserId);
        if (!survivor || !loser) continue;
        pairs.push({
          survivorId: survivor.id,
          loserId: loser.id,
          carry: carryFrom(survivor, loser, legsByParent),
        });
        used.add(keepRow.id);
        used.add(dropRow.id);
        paired.add(keepRow.id);
        paired.add(dropRow.id);
      }
    }
  }

  const moves: string[] = [];
  for (const row of dropRows) {
    if (paired.has(row.id) || ambiguousIds.has(row.id)) continue;
    moves.push(row.id);
    for (const legId of legsByParent.get(row.id) ?? []) moves.push(legId);
  }
  for (const pair of pairs) {
    const survivor = byId.get(pair.survivorId);
    if (survivor?.accountId !== drop.id) continue;
    for (const legId of legsByParent.get(survivor.id) ?? []) {
      if (!moves.includes(legId)) moves.push(legId);
    }
  }

  const reconciliation = reconcileWindow({
    rows: universe,
    keepId: keep.id,
    dropId: drop.id,
    window,
    pairs,
    moves,
    ambiguousIds,
  });

  return {
    ok: true,
    reason: null,
    pairs,
    moves,
    ambiguous: ambiguousGroups,
    refs: refsFor(drop.id, links, pairs, rows),
    balanceSource: balanceSourceFor(keep, drop, links),
    window,
    reconciliation,
  };
}

function reconcileWindow(input: {
  rows: readonly AccountMergeBooking[];
  keepId: string;
  dropId: string;
  window: AccountMergeWindow | null;
  pairs: readonly AccountMergePair[];
  moves: readonly string[];
  ambiguousIds: ReadonlySet<string>;
}): AccountMergeReconciliation {
  if (!input.window) return emptyReconciliation();
  const inside = input.rows.filter(
    (row) =>
      row.splitRole !== "leg" &&
      !input.ambiguousIds.has(row.id) &&
      inWindow(row.date, input.window as AccountMergeWindow),
  );
  const insideIds = new Set(inside.map((row) => row.id));
  const loserIds = new Set(
    input.pairs.map((pair) => pair.loserId).filter((id) => insideIds.has(id)),
  );
  const survivorDropIds = new Set(
    input.pairs
      .map((pair) => pair.survivorId)
      .filter((id) => {
        const row = inside.find((item) => item.id === id);
        return row?.accountId === input.dropId;
      }),
  );
  const moveIds = new Set(input.moves.filter((id) => insideIds.has(id)));
  const keptIds = new Set(
    inside
      .filter((row) => row.accountId === input.keepId && !loserIds.has(row.id))
      .map((row) => row.id),
  );
  const movedIds = new Set<string>([...moveIds, ...survivorDropIds]);
  for (const id of loserIds) movedIds.delete(id);
  const beforeKeepCents = sumCents(
    inside,
    new Set(
      inside
        .filter((row) => row.accountId === input.keepId)
        .map((row) => row.id),
    ),
  );
  const beforeDropCents = sumCents(
    inside,
    new Set(
      inside
        .filter((row) => row.accountId === input.dropId)
        .map((row) => row.id),
    ),
  );
  const keptCents = sumCents(inside, keptIds);
  const movedCents = sumCents(inside, movedIds);
  const droppedCents = sumCents(inside, loserIds);
  const afterKeepCents = keptCents + movedCents;
  const holds =
    beforeKeepCents + beforeDropCents ===
      keptCents + movedCents + droppedCents &&
    afterKeepCents === keptCents + movedCents;
  return {
    beforeKeepCents,
    beforeDropCents,
    keptCents,
    movedCents,
    droppedCents,
    afterKeepCents,
    holds,
  };
}

/** Drop-side rows the captain still has to decide. */
export function accountMergeUnresolvedAmbiguous(
  plan: AccountMergePlan,
  dropAccountId: string,
  rows: readonly AccountMergeBooking[],
  resolutions: Readonly<Record<string, AccountMergeResolution>>,
): string[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const pending: string[] = [];
  for (const group of plan.ambiguous) {
    for (const id of group.rowIds) {
      const row = byId.get(id);
      if (!row || row.accountId !== dropAccountId) continue;
      if (!resolutions[id]) pending.push(id);
    }
  }
  return pending;
}
