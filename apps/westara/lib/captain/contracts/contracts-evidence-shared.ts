/**
 * Link later Actuals onto an existing contract, and last-seen from evidence.
 * Does not create rows — attaching to a confirmed/suggested overlay is C4,
 * not silent-active (C2).
 */

import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";
import { cleanPayeeCore } from "@/lib/captain/budget/budget-rules-shared";
import {
  amountsWithinBand,
  contractMerchantKey,
  isUtilityContractCategory,
} from "@/lib/captain/contracts/contracts-scan-shared";
import {
  type ContractEvidenceBooking,
  type ContractKind,
  type ContractStatus,
  newestEvidenceBooking,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";

/** Suggested / active / paused pick up later matching Actuals. Ended and rejected do not. */
export const CONTRACT_EVIDENCE_RECONCILE_STATUSES = [
  "suggested",
  "active",
  "paused",
] as const satisfies readonly ContractStatus[];

export type ContractEvidenceReconcileStatus =
  (typeof CONTRACT_EVIDENCE_RECONCILE_STATUSES)[number];

export function contractStatusReconcilesEvidence(
  status: ContractStatus,
): status is ContractEvidenceReconcileStatus {
  return (CONTRACT_EVIDENCE_RECONCILE_STATUSES as readonly string[]).includes(
    status,
  );
}

/** Same window the pattern scan uses — later history still in play. */
export const CONTRACT_EVIDENCE_RECONCILE_WINDOW_DAYS = 400;

export const CONTRACT_EVIDENCE_ATTACH_LIMIT = 200;

export type ContractEvidenceMatchTarget = {
  id: string;
  status: ContractStatus;
  displayName: string;
  lastAmount: number | null;
  kind: ContractKind | null;
  category: string | null;
  /** Payee cores already on linked Actuals (display + bank). */
  linkedPayeeCores: readonly string[];
};

export type UnlinkedBookingForContract = {
  id: string;
  payee: string;
  bankPayee?: string | null;
  amount: number;
  flow: "income" | "expense";
  category: string | null;
  transferPairId: string | null;
};

/** Cleaned payee identity for matching a contract title to a booking. */
export function contractPayeeCoreKey(payee: string | null | undefined): string {
  const visible = visibleContractName(payee, "");
  const core = cleanPayeeCore(visible) || visible;
  return core.toLowerCase();
}

export function bookingPayeeCoreKeys(
  payee: string | null | undefined,
  bankPayee?: string | null,
): string[] {
  const keys = new Set<string>();
  for (const value of [payee, bankPayee]) {
    const full = contractPayeeCoreKey(value);
    if (full.length >= 2) keys.add(full);
    const merchant = contractMerchantKey(value);
    if (merchant.length >= 2) keys.add(merchant);
  }
  return [...keys];
}

export function bookingMatchesPayeeCore(
  payee: string | null | undefined,
  bankPayee: string | null | undefined,
  needle: string,
): boolean {
  if (needle.length < 2) return false;
  return bookingPayeeCoreKeys(payee, bankPayee).includes(needle);
}

/** Banks write "GmbH", "Gm" and "Gmb" for one payee, cut at the field end. */
const LEGAL_FORM_TAIL = /\s+(?:gm|gmb|gmbh|mbh|ag|kg|se|ug|e\.?\s?v\.?)$/i;
/** "Verkehr mbH (VV)" on one statement, "Verkehr mbH" on the next. */
const SHORT_NAME_TAIL = /\s+\([^()]*\)$/;

/** One payee under the spellings a bank uses for it. */
export function contractPayeeStem(key: string): string {
  const stem = key
    .replace(SHORT_NAME_TAIL, "")
    .replace(LEGAL_FORM_TAIL, "")
    .trim();
  return stem.length >= 4 ? stem : key;
}

function roundCents(value: number): number {
  return Math.round(value * 100);
}

export function contractAmountsEqual(
  a: number | null | undefined,
  b: number | null | undefined,
): boolean {
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
  return roundCents(a) === roundCents(b);
}

/**
 * Newest linked booking as a positive amount.
 * Empty evidence → null.
 */
export function lastSeenFromEvidence(
  bookings: readonly Pick<ContractEvidenceBooking, "date" | "amount">[],
): number | null {
  const best = newestEvidenceBooking(bookings);
  if (!best) return null;
  const amount = Math.abs(best.amount);
  return Number.isFinite(amount) ? amount : null;
}

/**
 * The contract amount stays once it is set, including a captain-typed value.
 * Evidence fills it only while empty. A later 400 booking must not replace 9,99.
 * A negative stored snapshot is normalized to its absolute value, not replaced
 * by a different booking.
 */
export function contractAmountAfterEvidence(input: {
  stored: number | null | undefined;
  evidence: readonly Pick<ContractEvidenceBooking, "date" | "amount">[];
}): number | null {
  const stored = input.stored;
  if (stored != null && Number.isFinite(stored)) return Math.abs(stored);
  return lastSeenFromEvidence(input.evidence);
}

export type ContractBookingAmountGroup = {
  /** Positive amount in major units, grouped to the cent. */
  amount: number;
  bookingIds: string[];
  /** Outside the contract amount band, so it can become its own contract. */
  outside: boolean;
};

function amountCents(amount: number): number {
  return Math.round(Math.abs(amount) * 100);
}

function bookingDay(date: string | null | undefined): string | null {
  if (!date) return null;
  const day = date.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

/**
 * The contract amount stops, and this cent group continues after that
 * date on more than one booking. One later charge is not a hike.
 * Undated bookings, or amounts that still overlap, are not a step.
 */
export function isContractAmountPriceStep(input: {
  bookings: readonly {
    id: string;
    amount: number;
    date?: string | null;
  }[];
  contractAmount: number;
  groupCents: number;
}): boolean {
  if (!Number.isFinite(input.contractAmount)) return false;
  const contractCents = amountCents(input.contractAmount);
  if (contractCents === input.groupCents) return false;
  let oldLast: string | null = null;
  let newFirst: string | null = null;
  let sawOld = false;
  let newCount = 0;
  for (const booking of input.bookings) {
    if (!Number.isFinite(booking.amount)) continue;
    const cents = amountCents(booking.amount);
    const inOld = cents === contractCents;
    const inNew = cents === input.groupCents;
    if (!inOld && !inNew) continue;
    const day = bookingDay(booking.date);
    if (!day) return false;
    if (inOld) {
      sawOld = true;
      if (oldLast == null || day > oldLast) oldLast = day;
    }
    if (inNew) {
      newCount += 1;
      if (newFirst == null || day < newFirst) newFirst = day;
    }
  }
  if (!sawOld || newCount < 2 || oldLast == null || newFirst == null) {
    return false;
  }
  return oldLast < newFirst;
}

/** Beyond this factor the same payee sells something else. */
export const CONTRACT_PRICE_MAX_RATIO = 2;

/**
 * Linked bookings grouped by amount. A group is `outside` only when the
 * contract amount is set, the group misses that amount band, and the group
 * is neither a price step off the contract amount nor the price before it.
 */
export function contractBookingAmountGroups(input: {
  bookings: readonly { id: string; amount: number; date?: string | null }[];
  contractAmount: number | null | undefined;
  category?: string | null;
  kind?: ContractKind | null;
}): ContractBookingAmountGroup[] {
  const buckets = new Map<number, string[]>();
  for (const booking of input.bookings) {
    if (!Number.isFinite(booking.amount)) continue;
    const cents = amountCents(booking.amount);
    const ids = buckets.get(cents);
    if (ids) ids.push(booking.id);
    else buckets.set(cents, [booking.id]);
  }
  const stored = input.contractAmount;
  const hasStored = stored != null && Number.isFinite(stored);
  const utility = isUtilityContractCategory(input.category, input.kind);
  const groups = [...buckets.entries()].map(([cents, bookingIds]) => {
    const amount = cents / 100;
    const priceStep =
      hasStored &&
      isContractAmountPriceStep({
        bookings: input.bookings,
        contractAmount: stored,
        groupCents: cents,
      });
    // The price before this one: it stopped, then the contract amount began.
    const formerPrice =
      hasStored &&
      bookingIds.length >= 2 &&
      Math.max(amount, Math.abs(stored)) <=
        Math.min(amount, Math.abs(stored)) * CONTRACT_PRICE_MAX_RATIO &&
      isContractAmountPriceStep({
        bookings: input.bookings,
        contractAmount: amount,
        groupCents: amountCents(stored),
      });
    return {
      amount,
      bookingIds,
      outside:
        hasStored &&
        !priceStep &&
        !formerPrice &&
        !amountsWithinBand(amount, Math.abs(stored), utility),
    };
  });
  groups.sort((a, b) => a.amount - b.amount);
  return groups;
}

export type SplitAmountReplayCandidate = {
  id: string;
  displayName: string;
  lastAmountCents: number | null;
  category: string | null;
  currency: string;
  cadence: string;
  createdAt: string;
  bookingCents: readonly number[];
  payeeKeys: readonly string[];
};

/**
 * A repeated split for the same parent amount. The child already holds that
 * cent group, was created after the parent, and matches the split name or
 * the same payee, plus category, currency, and cadence.
 */
export function pickSplitAmountReplay(input: {
  amountCents: number;
  displayName: string;
  parentCreatedAt: string;
  parentCategory: string | null;
  parentCurrency: string;
  parentCadence: string;
  parentPayeeKeys: readonly string[];
  candidates: readonly SplitAmountReplayCandidate[];
}): SplitAmountReplayCandidate | null {
  const name = input.displayName.trim();
  const currency = input.parentCurrency.trim().toUpperCase();
  const category = input.parentCategory?.trim() || null;
  const parentCreatedAt = input.parentCreatedAt;
  const parentKeys = new Set(
    input.parentPayeeKeys.filter((key) => key.length >= 2),
  );
  const matches = input.candidates.filter((candidate) => {
    if (candidate.lastAmountCents !== input.amountCents) return false;
    if (!candidate.bookingCents.includes(input.amountCents)) return false;
    if ((candidate.category?.trim() || null) !== category) return false;
    if (candidate.currency.trim().toUpperCase() !== currency) return false;
    if (candidate.cadence !== input.parentCadence) return false;
    if (!(candidate.createdAt > parentCreatedAt)) return false;
    const sameName = candidate.displayName.trim() === name;
    const sharedPayee = candidate.payeeKeys.some((key) => parentKeys.has(key));
    return sameName || sharedPayee;
  });
  if (matches.length === 0) return null;
  matches.sort((a, b) => {
    const aName = a.displayName.trim() === name ? 1 : 0;
    const bName = b.displayName.trim() === name ? 1 : 0;
    if (aName !== bName) return bName - aName;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return matches[0] ?? null;
}

function needlesForContract(contract: ContractEvidenceMatchTarget): string[] {
  const needles = new Set<string>();
  const name = contractPayeeCoreKey(contract.displayName);
  if (name.length >= 2) needles.add(name);
  for (const core of contract.linkedPayeeCores) {
    if (core.length >= 2) needles.add(core);
  }
  return [...needles];
}

export function liveContractsMatchingPayee(
  contracts: readonly ContractEvidenceMatchTarget[],
  booking: Pick<UnlinkedBookingForContract, "payee" | "bankPayee">,
): ContractEvidenceMatchTarget[] {
  const live = contracts.filter((row) =>
    contractStatusReconcilesEvidence(row.status),
  );
  const matches = new Map<string, ContractEvidenceMatchTarget>();
  const bookingKeys = bookingPayeeCoreKeys(booking.payee, booking.bankPayee);
  for (const contract of live) {
    const needles = needlesForContract(contract);
    if (needles.some((needle) => bookingKeys.includes(needle))) {
      matches.set(contract.id, contract);
    }
  }
  return [...matches.values()];
}

function bookingInsideContractBand(
  contract: ContractEvidenceMatchTarget,
  amount: number,
  sole: boolean,
): boolean {
  const last = contract.lastAmount;
  if (last == null || !Number.isFinite(last)) return sole;
  if (!Number.isFinite(amount)) return false;
  return amountsWithinBand(
    Math.abs(amount),
    Math.abs(last),
    isUtilityContractCategory(contract.category, contract.kind),
  );
}

/**
 * One live contract at that title → attach when the booking is inside the
 * amount band, or when that contract amount is still empty.
 * Two contracts at one payee (Festnetz + Mobilfunk) → the band must uniquely
 * pick one. A booking outside the remaining band stays unlinked, including
 * after a split child is deleted.
 */
export function pickLiveContractForBooking(
  contracts: readonly ContractEvidenceMatchTarget[],
  booking: UnlinkedBookingForContract,
): ContractEvidenceMatchTarget | null {
  const live = liveContractsMatchingPayee(contracts, booking);
  if (live.length === 0) return null;
  const sole = live.length === 1;
  const unique = live.filter((contract) =>
    bookingInsideContractBand(contract, booking.amount, sole),
  );
  return unique.length === 1 ? (unique[0] ?? null) : null;
}

/**
 * Assign unlinked expenses to live contracts by cleaned payee.
 * One contract at that title → attach inside the amount band (an empty
 * amount still accepts the booking). Two contracts at one payee → the band
 * must uniquely pick one. Outside the band, the booking stays unlinked.
 */
export function assignUnlinkedBookingsToContracts(input: {
  contracts: readonly ContractEvidenceMatchTarget[];
  bookings: readonly UnlinkedBookingForContract[];
}): Map<string, string[]> {
  const assigned = new Map<string, string[]>();
  const taken = new Set<string>();
  const counts = new Map<string, number>();

  for (const booking of input.bookings) {
    if (taken.has(booking.id)) continue;
    if (booking.flow !== "expense") continue;
    if (booking.transferPairId) continue;
    if (isBudgetAccountTransferCategory(booking.category ?? "")) continue;
    if (!Number.isFinite(booking.amount) || booking.amount === 0) continue;

    const chosen = pickLiveContractForBooking(input.contracts, booking);
    if (!chosen) continue;

    const used = counts.get(chosen.id) ?? 0;
    if (used >= CONTRACT_EVIDENCE_ATTACH_LIMIT) continue;

    taken.add(booking.id);
    counts.set(chosen.id, used + 1);
    const list = assigned.get(chosen.id) ?? [];
    list.push(booking.id);
    assigned.set(chosen.id, list);
  }

  return assigned;
}

/**
 * What the evidence attach reads, in one line: the counts and change times
 * (summed) of the book's bookings and contracts, and the day (the window
 * moves daily).
 * Every edit to a field the matching reads moves an updated_at; deletes move
 * a count. Same fingerprint as the last run: the attach has nothing to do.
 */
export type ContractEvidenceFingerprintParts = {
  day: string;
  bookingCount: number;
  bookingsChangedAt: string | null;
  contractCount: number;
  contractsChangedAt: string | null;
};

/** Raise when the matching changes, so a settled book is read once more. */
const CONTRACT_MATCHING_VERSION = 2;

export function contractEvidenceFingerprint(
  parts: ContractEvidenceFingerprintParts,
): string {
  return [
    CONTRACT_MATCHING_VERSION,
    parts.day,
    parts.bookingCount,
    parts.bookingsChangedAt ?? "-",
    parts.contractCount,
    parts.contractsChangedAt ?? "-",
  ].join("|");
}

/**
 * Last fingerprint per book after a finished attach. Per server instance: a
 * miss (restart, another instance) only means one full attach more.
 */
export function createContractEvidenceRunCache(limit = 5000) {
  const lastRun = new Map<string, string>();
  return {
    isCurrent(bookUserId: string, fingerprint: string): boolean {
      return lastRun.get(bookUserId) === fingerprint;
    },
    remember(bookUserId: string, fingerprint: string): void {
      if (!lastRun.has(bookUserId) && lastRun.size >= limit) lastRun.clear();
      lastRun.set(bookUserId, fingerprint);
    },
    forget(bookUserId: string): void {
      lastRun.delete(bookUserId);
    },
  };
}
