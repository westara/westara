/**
 * Soft identity for Actuals AIS lines — date + amount + account + flow.
 * Beschreibung / payee is a label, not identity (captains rename bank text).
 * Rename signal = shared distinctive token after bank boilerplate is stripped.
 */

import {
  type CamtRefKind,
  classifyImportHashSlotOrigin,
  findStoredBankCsvImportHash,
  type ImportHashSlotOrigin,
  isBankCsvImportHash,
  parseBankCsvImportRefFromHash,
} from "@/lib/captain/ai/bank-csv-types-shared";
import {
  bankAisCashRemoteKey,
  bankAisImportHashesAreRelated,
  isBankAisContentImportHash,
  isBankAisImportHash,
  parseBankAisCashImportHash,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { healBankBookingPayee } from "@/lib/captain/budget/bank-booking-identity-shared";
import { budgetTransactionOccupiesImportSkipSlot } from "@/lib/captain/budget/budget-split-shared";
import { budgetTransactionIsInboxHidden } from "@/lib/captain/budget/budget-transactions-shared";
import { parseGermanDateInput } from "@/lib/captain/core/date-input-shared";
import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";

export type BudgetActualsIdentityInput = {
  accountId?: string | null;
  date: string;
  amount: number;
  flow: "income" | "expense";
};

export function budgetActualsSoftIdentityKey(
  input: BudgetActualsIdentityInput,
): string | null {
  const accountId = input.accountId?.trim();
  if (!accountId) return null;
  const rawDate = input.date.trim();
  if (!rawDate) return null;
  const date = parseGermanDateInput(rawDate) ?? rawDate;
  const amount = Math.abs(Number(input.amount));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const signed = input.flow === "income" ? amount : -amount;
  return `${accountId}|${date}|${signed.toFixed(2)}`;
}

export function budgetActualsIsSoftIdentityTwin(
  left: BudgetActualsIdentityInput,
  right: BudgetActualsIdentityInput,
): boolean {
  const a = budgetActualsSoftIdentityKey(left);
  const b = budgetActualsSoftIdentityKey(right);
  return Boolean(a && b && a === b);
}

/** Bank/SEPA chrome — never a rename signal on its own. */
const PAYEE_BOILERPLATE_TOKENS = new Set([
  "sepa",
  "lastschrift",
  "lastsch",
  "ueberweisung",
  "uberweisung",
  "gutschrift",
  "gutschr",
  "verwendungszweck",
  "dauerauftrag",
  "kartenzahlung",
  "girocard",
  "endtoend",
  "glaeubiger",
  "glaubiger",
  "einmalig",
  "wiederkehrend",
  "wertstellung",
  "kundenreferenz",
  "transaktion",
  "auftraggeber",
  "kontonr",
  "iban",
  "gmbh",
]);

const YEAR_TOKEN = /^(?:19|20)\d{2}$/;
const LONG_DIGIT_TOKEN = /^\d{5,}$/;

function normalizePayeeText(value: string): string {
  return foldEuropeanLetters(value);
}

function isDistinctivePayeeToken(token: string): boolean {
  if (token.length < 4) return false;
  if (PAYEE_BOILERPLATE_TOKENS.has(token)) return false;
  if (YEAR_TOKEN.test(token) || LONG_DIGIT_TOKEN.test(token)) return false;
  return true;
}

/** Distinctive leftover tokens after bank boilerplate, years, and long refs. */
export function payeeDistinctiveTokens(value: string): string[] {
  const headline = healBankBookingPayee(value).title || value;
  return normalizePayeeText(headline)
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .filter(isDistinctivePayeeToken);
}

/** ERSTATT matches FINANZAMT … ERSTATT. SEPA / LASTSCHRIFT / GmbH do not. */
export function payeeHasTokenOverlap(a: string, b: string): boolean {
  const right = new Set(payeeDistinctiveTokens(b));
  if (right.size === 0) return false;
  return payeeDistinctiveTokens(a).some((token) => right.has(token));
}

const PAYEE_ISIN = /\b([A-Z]{2}[A-Z0-9]{9}\d)\b/i;
const PAYEE_WKN = /\bWKN\s+([A-Z0-9]{6})\b/i;
const PAYEE_EREF = /\bEREF[:\s]+([A-Z0-9/-]{6,})\b/i;
const PAYEE_ELV = /\b(ELV\d{6,})\b/i;
const PAYEE_ORDER = /\b(?:orderid|order-id)\s*[:\s]?\s*(\d{6,})\b/i;
const PAYEE_UMSATZ_VOM = /\bumsatz\s+vom\s+(\d{1,2}\.\d{1,2}\.\d{2,4})\b/i;
const PAYEE_LONG_REF = /\d{8,}/g;
/** Card RRN — `REF 100200` or spaced `REF 43 5518/250101`. Not the EREF in EREF:. */
const PAYEE_REF = /\bref\.?[:\s]+(\d[\d ]{3,24}\d)/i;
const RETRIEVAL_REF_MIN_DIGITS = 6;

export type PayeeBookingIdentifiers = {
  wkn: string | null;
  isin: string | null;
  /** Card slip purchase day (`Umsatz vom 15.08.2026`) as YYYY-MM-DD. */
  umsatzVom: string | null;
  /** Retrieval reference (`REF 100200`), digits only. */
  ref: string | null;
  eref: string | null;
  elv: string | null;
  orderId: string | null;
  refs: string[];
};

function parsePayeeRetrievalRef(text: string): string | null {
  const raw = PAYEE_REF.exec(text)?.[1]?.trim();
  if (!raw) return null;
  const groups = raw.split(/\s+/).filter((group) => /^\d+$/.test(group));
  let joined = "";
  for (const group of groups) {
    joined += group;
    if (joined.length >= RETRIEVAL_REF_MIN_DIGITS) return joined;
  }
  return null;
}

function typedIdentifiersConflict(
  left: string | null,
  right: string | null,
): boolean {
  return Boolean(left && right && left !== right);
}

/** Stable bank refs — WKN / ISIN / REF / EREF / ELV / order id / long digits. */
export function payeeBookingIdentifiers(
  value: string | null | undefined,
): PayeeBookingIdentifiers {
  const text = foldEuropeanLetters(value);
  const wkn = PAYEE_WKN.exec(text)?.[1]?.toUpperCase() ?? null;
  const isin = PAYEE_ISIN.exec(text)?.[1]?.toUpperCase() ?? null;
  const umsatzRaw = PAYEE_UMSATZ_VOM.exec(text)?.[1];
  const umsatzVom = umsatzRaw
    ? (parseGermanDateInput(umsatzRaw) ?? umsatzRaw)
    : null;
  const ref = parsePayeeRetrievalRef(text);
  const eref = PAYEE_EREF.exec(text)?.[1]?.toUpperCase() ?? null;
  const elv = PAYEE_ELV.exec(text)?.[1]?.toUpperCase() ?? null;
  const orderId = PAYEE_ORDER.exec(text)?.[1] ?? null;
  const refs = new Set<string>();
  if (ref) refs.add(`ref:${ref}`);
  if (eref) refs.add(`eref:${eref}`);
  if (elv) refs.add(elv);
  if (orderId) refs.add(`order:${orderId}`);
  for (const match of text.matchAll(PAYEE_LONG_REF)) {
    const digits = match[0];
    if (digits) refs.add(`n:${digits}`);
  }
  if (wkn) refs.add(`wkn:${wkn}`);
  if (isin) refs.add(`isin:${isin}`);
  if (umsatzVom) refs.add(`umsatz:${umsatzVom}`);
  return { wkn, isin, umsatzVom, ref, eref, elv, orderId, refs: [...refs] };
}

/**
 * Both sides present a typed bank id and they disagree — two real bookings.
 * One-sided REF / EREF stays compatible with a renamed or shorter twin.
 */
export function payeeBookingIdentifiersConflict(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  const left = payeeBookingIdentifiers(a);
  const right = payeeBookingIdentifiers(b);
  return (
    typedIdentifiersConflict(left.wkn, right.wkn) ||
    typedIdentifiersConflict(left.isin, right.isin) ||
    typedIdentifiersConflict(left.umsatzVom, right.umsatzVom) ||
    typedIdentifiersConflict(left.ref, right.ref) ||
    typedIdentifiersConflict(left.eref, right.eref) ||
    typedIdentifiersConflict(left.elv, right.elv) ||
    typedIdentifiersConflict(left.orderId, right.orderId)
  );
}

export function payeeHasStableBookingRefOverlap(a: string, b: string): boolean {
  if (payeeBookingIdentifiersConflict(a, b)) return false;
  const left = new Set(payeeBookingIdentifiers(a).refs);
  if (left.size === 0) return false;
  return payeeBookingIdentifiers(b).refs.some((ref) => left.has(ref));
}

export function budgetActualsPayeesLookLikeSameBooking(
  left: string,
  right: string,
): boolean {
  if (payeeBookingIdentifiersConflict(left, right)) return false;
  if (payeeHasStableBookingRefOverlap(left, right)) return true;
  const foldedLeft = foldEuropeanLetters(left).replace(/\s+/g, " ").trim();
  const foldedRight = foldEuropeanLetters(right).replace(/\s+/g, " ").trim();
  if (!foldedLeft || !foldedRight) return false;
  if (foldedLeft === foldedRight) return true;
  const maxLen = Math.max(foldedLeft.length, foldedRight.length);
  if (
    maxLen >= 32 &&
    (foldedLeft.includes(foldedRight) || foldedRight.includes(foldedLeft))
  ) {
    return true;
  }
  if (payeeHasSharedChunk(foldedLeft, foldedRight, 28)) return true;
  return maxLen >= 32 && payeeHasTokenOverlap(left, right);
}

function payeeHasSharedChunk(
  left: string,
  right: string,
  chunk: number,
): boolean {
  if (left.length < chunk || right.length < chunk) return false;
  const haystack = right.length >= left.length ? right : left;
  const needle = haystack === right ? left : right;
  for (let i = 0; i <= needle.length - chunk; i++) {
    if (haystack.includes(needle.slice(i, i + chunk))) return true;
  }
  return false;
}

/**
 * File import (CAMT / CSV) vs existing Holen / AIS.
 * Same cash account + booking date + signed amount — one AIS slot per file line.
 * Payee is a label (counterpart vs remittance) and must not gate the skip,
 * or an overlapping Kontoauszug doubles the live window.
 */
export function budgetActualsShouldSkipFileAgainstAis(input: {
  existingAisCount: number;
  matchedInBatch: number;
}): boolean {
  if (input.existingAisCount <= 0) return false;
  if (input.matchedInBatch < 0) return false;
  return input.matchedInBatch < input.existingAisCount;
}

export type BudgetActualsSoftIdentitySlotRow = {
  accountId?: string | null;
  date: string;
  amount?: number | null;
  flow?: "income" | "expense" | string | null;
  importHash?: string | null;
  splitRole?: string | null;
  cleared?: boolean | null;
  /** `account_statements.source`. Slot tally only. */
  statementSource?: "camt" | "csv" | "csv_manual" | "ais" | "manual" | null;
  /** Set when this Holen/manual row stands for one bank line. Not a slot. */
  linkedImportHash?: string | null;
  /** Booking text. Only a cleared hashed row's text slot (C-1) reads it. */
  payee?: string | null;
  bankPayee?: string | null;
};

export type BudgetActualsSoftIdentitySlotTally = {
  /** Every counted slot. An incoming line with no CAMT kind consumes this. */
  count: number;
  /** At least one counted slot is Open Banking (`bankais:`). */
  openBanking: boolean;
  /** Refless, Holen, manual, legacy content-hash, CSV/Grok plain `ref:`. */
  otherSlots: number;
  /** Open Banking rows inside `otherSlots`. */
  otherOpenBanking: boolean;
  /** CAMT-origin rows keyed by ref kind. */
  refSlots: Partial<Record<CamtRefKind, number>>;
  /**
   * Cleared (inbox-hidden) bank-file / Holen rows: booking texts per row.
   * Not in `count`. Only a refless line with a matching text takes one (C-1).
   */
  hiddenTexts?: string[][];
  /** Booking texts of the counted (visible) rows. A hidden row they match adds no slot. */
  visibleTexts?: string[][];
  /**
   * Booking texts of visible rows this batch already claimed (stored hash,
   * legacy, in-file link, Replace). Not a slot; they still cover a hidden
   * twin in the card slip window (C384-1).
   */
  claimedTexts?: string[][];
};

const CAMT_REF_KINDS: readonly CamtRefKind[] = ["servicer", "ntry", "e2e"];

function emptySoftIdentityTally(): BudgetActualsSoftIdentitySlotTally {
  return {
    count: 0,
    openBanking: false,
    otherSlots: 0,
    otherOpenBanking: false,
    refSlots: {},
  };
}

/**
 * Slots an incoming line may consume.
 * Same CAMT ref kind with a different ref is a distinct booking, not a slot.
 * Every other mix keeps counting. A hash that is not clearly CAMT is "other".
 */
export function budgetActualsSoftSlotsConsumed(input: {
  tally: BudgetActualsSoftIdentitySlotTally | undefined;
  incoming: ImportHashSlotOrigin;
}): { count: number; openBanking: boolean } {
  const tally = input.tally;
  if (!tally) return { count: 0, openBanking: false };
  if (input.incoming.bucket !== "camt") {
    return { count: tally.count, openBanking: tally.openBanking };
  }
  let count = tally.otherSlots;
  for (const kind of CAMT_REF_KINDS) {
    if (kind === input.incoming.kind) continue;
    count += tally.refSlots[kind] ?? 0;
  }
  return {
    count,
    openBanking: tally.otherOpenBanking && tally.otherSlots > 0,
  };
}

function hiddenSlotText(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim().toUpperCase();
}

/** Normalized booking texts of a stored row: bank text, then payee. */
function slotRowTexts(
  row: Pick<BudgetActualsSoftIdentitySlotRow, "payee" | "bankPayee">,
): string[] {
  return [row.bankPayee, row.payee].map(hiddenSlotText).filter(Boolean);
}

/**
 * Incoming shop/payee text of a file line for a C-1 text slot, preview and
 * persist alike: the shop line (`payee`, preview `description`), not the
 * frozen card-processor label (`bankPayee`), which is only a fallback.
 */
export function budgetActualsIncomingSlotText(line: {
  payee?: string | null;
  description?: string | null;
  bankPayee?: string | null;
}): string {
  const shop = (line.payee ?? line.description ?? "").trim();
  return shop || (line.bankPayee ?? "").trim();
}

function slotTextsMatch(texts: readonly string[], text: string): boolean {
  return texts.some((stored) =>
    budgetActualsPayeesLookLikeSameBooking(stored, text),
  );
}

/**
 * Hidden rows (indexes into `hiddenTexts`) a file line may take (C-1).
 * Only a refless line (no bank ref) with a matching text; a line with its
 * own bank ref never does (#359). A hidden drop whose visible keep on this
 * key already matches the text is that booking, not a second slot (C1-1).
 */
function hiddenSlotCandidates(input: {
  tally: BudgetActualsSoftIdentitySlotTally | undefined;
  incomingHash: string | null | undefined;
  incomingText: string | null | undefined;
  /** Hidden rows already covered by visible keeps (window path). */
  covered?: number;
}): number[] {
  const hidden = input.tally?.hiddenTexts;
  if (!hidden?.length) return [];
  if (parseBankCsvImportRefFromHash(input.incomingHash) != null) return [];
  const text = hiddenSlotText(input.incomingText);
  if (!text) return [];
  const matching = hidden.flatMap((texts, index) =>
    slotTextsMatch(texts, text) ? [index] : [],
  );
  // Claimed keeps cover their twin on the own key too (C384-1, O387-1).
  const keeps = [input.tally?.visibleTexts, input.tally?.claimedTexts];
  const covered =
    input.covered ??
    keeps.flat().filter((t) => t && slotTextsMatch(t, text)).length;
  return matching.slice(covered);
}

/**
 * Text matches on one soft key (C384-1): hidden rows and visible keeps,
 * claimed keeps included. The card slip window sums these over every key
 * it reads, so a keep on the booking day covers a twin on the slip day.
 */
export function budgetActualsSlotTextMatches(
  tally: BudgetActualsSoftIdentitySlotTally | undefined,
  incomingText: string,
): { hidden: number; keeps: number } {
  const text = hiddenSlotText(incomingText);
  if (!tally || !text) return { hidden: 0, keeps: 0 };
  const count = (rows: string[][] | undefined) =>
    (rows ?? []).filter((texts) => slotTextsMatch(texts, text)).length;
  return {
    hidden: count(tally.hiddenTexts),
    keeps: count(tally.visibleTexts) + count(tally.claimedTexts),
  };
}

/** Slots a file line may consume (visible + free hidden, before any is taken). */
export function budgetActualsSoftSlotCountForLine(input: {
  tally: BudgetActualsSoftIdentitySlotTally | undefined;
  incomingHash: string | null | undefined;
  incomingText: string | null | undefined;
}): { count: number; openBanking: boolean } {
  const base = budgetActualsSoftSlotsConsumed({
    tally: input.tally,
    incoming: classifyImportHashSlotOrigin(input.incomingHash),
  });
  const hidden = hiddenSlotCandidates(input).length;
  return { count: base.count + hidden, openBanking: base.openBanking };
}

/** Slots taken so far in one batch, per soft key. */
export type BudgetActualsSoftSlotUse = {
  /** Visible slots taken (persist shares this with the Holen paths). */
  matched: Map<string, number>;
  /** Hidden rows taken, by index into `hiddenTexts` (C1-3). */
  hiddenUsed: Map<string, Set<number>>;
};

/**
 * Take one slot for a file line, preview and persist alike. A refless line
 * with a matching text takes the first unused matching hidden row; any
 * other line (or when none is left) takes a visible slot. Hidden rows are
 * consumed per row, apart from the visible counter, so the result does not
 * depend on line order (C1-3). Returns null when the line is new.
 */
export function budgetActualsTakeSoftSlotForLine(input: {
  ident: string;
  tally: BudgetActualsSoftIdentitySlotTally | undefined;
  incomingHash: string | null | undefined;
  incomingText: string | null | undefined;
  use: BudgetActualsSoftSlotUse;
  /** Take a hidden text slot only, never a text-blind visible one. */
  hiddenOnly?: boolean;
  /** Hidden rows on this key covered by keeps on any window key (C384-1). */
  covered?: number;
}): { openBanking: boolean } | null {
  const { ident, use } = input;
  const base = budgetActualsSoftSlotsConsumed({
    tally: input.tally,
    incoming: classifyImportHashSlotOrigin(input.incomingHash),
  });
  const used = use.hiddenUsed.get(ident) ?? new Set<number>();
  const free = hiddenSlotCandidates(input).find((index) => !used.has(index));
  if (free !== undefined) {
    used.add(free);
    use.hiddenUsed.set(ident, used);
    return { openBanking: base.openBanking };
  }
  if (input.hiddenOnly) return null;
  const matchedInBatch = use.matched.get(ident) ?? 0;
  if (
    !budgetActualsShouldSkipFileAgainstAis({
      existingAisCount: base.count,
      matchedInBatch,
    })
  ) {
    return null;
  }
  use.matched.set(ident, matchedInBatch + 1);
  return { openBanking: base.openBanking };
}

/** C-1: a cleared bank-file / Holen row this batch has not claimed. */
function budgetActualsHiddenTextSlotTexts(
  row: BudgetActualsSoftIdentitySlotRow,
  claimedImportHashes?: ReadonlySet<string> | null,
): string[] | null {
  if (row.cleared !== true) return null;
  if (row.splitRole === "identity" || row.splitRole === "leg") return null;
  const hash = row.importHash?.trim() ?? "";
  if (!hash || claimedImportHashes?.has(hash)) return null;
  if (!isBankCsvImportHash(hash) && !isBankAisImportHash(hash)) return null;
  const texts = slotRowTexts(row);
  return texts.length > 0 ? texts : null;
}

/**
 * Soft-identity skip slot against a file line.
 * Occupies an import slot (not a split leg) and is a split identity or
 * inbox-visible. A cleared hashed twin does not. A hash already claimed
 * in this batch by a stored, legacy, or in-file match does not either.
 */
export function budgetActualsRowCountsAsSoftIdentitySlot(
  row: Pick<
    BudgetActualsSoftIdentitySlotRow,
    "importHash" | "splitRole" | "cleared"
  >,
  claimedImportHashes?: ReadonlySet<string> | null,
): boolean {
  const splitRole =
    row.splitRole === "identity" || row.splitRole === "leg"
      ? row.splitRole
      : null;
  if (!budgetTransactionOccupiesImportSkipSlot({ splitRole })) return false;
  const identity = splitRole === "identity";
  if (
    !identity &&
    budgetTransactionIsInboxHidden({
      cleared: row.cleared === true,
      importHash: row.importHash ?? null,
      splitRole,
    })
  ) {
    return false;
  }
  const hash = row.importHash?.trim() ?? "";
  if (hash && claimedImportHashes?.has(hash)) return false;
  return true;
}

/**
 * F7b: a soft slot a bank line may link to. Holen (`bankais:`) or manual
 * (no hash), not linked yet. File-import rows (content, ref, servicer) are
 * never linked; they go through the hash and legacy paths.
 */
export function budgetActualsRowIsLinkableSlot(
  row: Pick<
    BudgetActualsSoftIdentitySlotRow,
    "importHash" | "splitRole" | "cleared" | "linkedImportHash"
  >,
  claimedImportHashes?: ReadonlySet<string> | null,
): boolean {
  if (row.linkedImportHash?.trim()) return false;
  const hash = row.importHash?.trim() ?? "";
  if (hash && !isBankAisImportHash(hash)) return false;
  return budgetActualsRowCountsAsSoftIdentitySlot(row, claimedImportHashes);
}

/** Only a file line with a bank ref (`ref:` key) links a slot row. */
export function bankCsvLineCanLinkSlot(
  importHash: string | null | undefined,
): boolean {
  return parseBankCsvImportRefFromHash(importHash) != null;
}

export type BankCsvLinkedSlotHit = {
  accountId: string | null;
  /** The linked row is Holen — the line keeps the „Schon von Holen“ label. */
  openBanking: boolean;
};

/** Stored linked row for this line's primary (or an older alias), or null. */
export function findBankCsvLinkedSlot(
  importHash: string | null | undefined,
  linked: ReadonlyMap<string, BankCsvLinkedSlotHit>,
  accountId: string | null | undefined,
): BankCsvLinkedSlotHit | null {
  const key = findStoredBankCsvImportHash(importHash, linked);
  const hit = key ? linked.get(key) : undefined;
  if (!hit) return null;
  const wanted = accountId?.trim() || "";
  if (!wanted || hit.accountId !== wanted) return null;
  return hit;
}

/** Linkable slot rows per account + date + signed amount (preview count). */
export function countBudgetActualsLinkableSlots(
  rows: readonly BudgetActualsSoftIdentitySlotRow[],
  options: {
    accountId: string;
    claimedImportHashes?: ReadonlySet<string> | null;
  },
): Map<string, number> {
  const wanted = options.accountId.trim();
  const counts = new Map<string, number>();
  for (const row of rows) {
    const accountId = row.accountId?.trim() || "";
    if (!accountId || accountId !== wanted) continue;
    if (!budgetActualsRowIsLinkableSlot(row, options.claimedImportHashes)) {
      continue;
    }
    const ident = budgetActualsSoftIdentityKey({
      accountId,
      date: row.date,
      amount: Number(row.amount),
      flow: row.flow === "income" ? "income" : "expense",
    });
    if (ident) counts.set(ident, (counts.get(ident) ?? 0) + 1);
  }
  return counts;
}

/** Linked slot rows on this account, keyed by the line hash they stand for. */
export function indexBankCsvLinkedSlots(
  rows: readonly Pick<
    BudgetActualsSoftIdentitySlotRow,
    "accountId" | "importHash" | "linkedImportHash"
  >[],
): Map<string, BankCsvLinkedSlotHit> {
  const linked = new Map<string, BankCsvLinkedSlotHit>();
  for (const row of rows) {
    const hash = row.linkedImportHash?.trim();
    if (!hash || linked.has(hash)) continue;
    linked.set(hash, {
      accountId: row.accountId?.trim() || null,
      openBanking: isBankAisImportHash(row.importHash),
    });
  }
  return linked;
}

/** One tally per account + date + signed amount. Any source may count. */
export function tallyBudgetActualsSoftIdentitySlots(
  rows: readonly BudgetActualsSoftIdentitySlotRow[],
  options?: {
    accountId?: string | null;
    claimedImportHashes?: ReadonlySet<string> | null;
    /**
     * Stored hash -> window texts of the file lines claiming that row by its
     * own hash (`budgetActualsClaimedCoverTexts`, C384-1). Extra cover texts
     * of a claimed keep; never a slot.
     */
    claimedCoverTexts?: ReadonlyMap<string, readonly string[]> | null;
  },
): Map<string, BudgetActualsSoftIdentitySlotTally> {
  const wanted = options?.accountId?.trim() || "";
  const claimed = options?.claimedImportHashes;
  const cover = options?.claimedCoverTexts;
  const slots = new Map<string, BudgetActualsSoftIdentitySlotTally>();
  for (const row of rows) {
    const accountId = row.accountId?.trim() || "";
    if (!accountId) continue;
    if (wanted && accountId !== wanted) continue;
    // A linked row stands for one bank line. It stays a slot of that line's
    // kind, unless that very line is in this batch.
    const linkedHash = row.linkedImportHash?.trim() || "";
    if (linkedHash && claimed?.has(linkedHash)) continue;
    const amount = Number(row.amount);
    if (!Number.isFinite(amount)) continue;
    const flow = row.flow === "income" ? "income" : "expense";
    const ident = budgetActualsSoftIdentityKey({
      accountId,
      date: row.date,
      amount,
      flow,
    });
    if (!ident) continue;
    if (!budgetActualsRowCountsAsSoftIdentitySlot(row, claimed)) {
      if (claimed && budgetActualsRowCountsAsSoftIdentitySlot(row, null)) {
        // Claimed visible keep: no slot, but it still covers a twin (C384-1).
        // Real VR CSV path: the stored payee is the holder headline; the
        // claiming line's shop text covers the twin too.
        const hash = row.importHash?.trim() || "";
        const kept = [
          ...slotRowTexts(row),
          ...((hash && cover?.get(hash)) || [])
            .map(hiddenSlotText)
            .filter(Boolean),
        ];
        if (kept.length === 0) continue;
        const tally = slots.get(ident) ?? emptySoftIdentityTally();
        tally.claimedTexts = [...(tally.claimedTexts ?? []), kept];
        slots.set(ident, tally);
        continue;
      }
      const texts = budgetActualsHiddenTextSlotTexts(row, claimed);
      if (!texts) continue;
      const hidden = slots.get(ident) ?? emptySoftIdentityTally();
      hidden.hiddenTexts = [...(hidden.hiddenTexts ?? []), texts];
      slots.set(ident, hidden);
      continue;
    }
    const prev = slots.get(ident) ?? emptySoftIdentityTally();
    prev.count += 1;
    const texts = slotRowTexts(row);
    if (texts.length > 0) {
      prev.visibleTexts = [...(prev.visibleTexts ?? []), texts];
    }
    const origin = linkedHash
      ? classifyImportHashSlotOrigin(linkedHash)
      : classifyImportHashSlotOrigin(row.importHash, {
          statementSource: row.statementSource,
        });
    if (origin.bucket === "camt") {
      prev.refSlots[origin.kind] = (prev.refSlots[origin.kind] ?? 0) + 1;
    } else {
      prev.otherSlots += 1;
      if (isBankAisImportHash(row.importHash)) prev.otherOpenBanking = true;
    }
    if (isBankAisImportHash(row.importHash)) prev.openBanking = true;
    slots.set(ident, prev);
  }
  return slots;
}

/**
 * Re-fetch skip after a captain renamed the bank text.
 * Exactly one existing line on that identity, and a distinctive shared token
 * so a second coffee (or Netflix vs Disney+) the same day is still imported.
 */
export function budgetActualsSoftIdentityShouldSkip(input: {
  existingCount: number;
  incomingPayee: string;
  existingPayee: string | null;
}): boolean {
  if (input.existingCount !== 1) return false;
  const incoming = input.incomingPayee.trim();
  const existing = input.existingPayee?.trim() ?? "";
  if (!incoming || !existing) return false;
  return payeeHasTokenOverlap(existing, incoming);
}

export type BudgetActualsAisRemintStored = {
  importHash: string | null;
  payee: string;
  bankPayee?: string | null;
  /** Set when the caller has not already grouped by account. */
  accountId?: string | null;
};

/** Payee plus frozen bank text — provider switch must see both. */
export function budgetActualsAisImportPayeeText(input: {
  payee?: string | null;
  bankPayee?: string | null;
}): string {
  return [input.payee, input.bankPayee]
    .map((value) => value?.trim() ?? "")
    .filter(Boolean)
    .join("\n");
}

/** Bank booking text — Autopilot may have rewritten `payee`. */
export function budgetActualsBookingPayeeText(row: {
  payee: string | null | undefined;
  bankPayee?: string | null;
}): string {
  return row.bankPayee?.trim() || row.payee || "";
}

/**
 * Card-scheme and Buchungstext chrome. Stripped before a provider-switch
 * compare so "VISA Debitkartenumsatz Golfclub" and "Golfclub" are one booking.
 * Longer phrases first.
 */
const PROVIDER_SWITCH_GENERIC_PHRASES = [
  "visa debitkartenumsatz",
  "visa kreditkartenumsatz",
  "mastercard debitkartenumsatz",
  "debitkartenumsatz",
  "kreditkartenumsatz",
  "kartenzahlung girocard",
  "ec kartenzahlung",
  "kartenzahlung",
  "girocard",
  "sepa lastschrift",
  "basislastschrift",
  "lastschrift",
  "dauerauftrag",
  "ueberweisung",
  "gutschrift",
  "apple pay",
  "google pay",
];

const PROVIDER_SWITCH_NOISE_TOKENS = new Set([
  "sepa",
  "gmbh",
  "ag",
  "kg",
  "ohg",
  "ug",
  "co",
  "und",
  "the",
  "von",
  "fuer",
  "fur",
  "sagt",
  "danke",
]);

/** Counterpart left after card prefixes, refs, and bank chrome. Empty = generic. */
function providerSwitchCounterpartyNorm(value: string): string {
  let text = foldEuropeanLetters(value).replace(/\s+/g, " ").trim();
  text = text.replace(/\d{5,}/g, " ");
  for (const phrase of PROVIDER_SWITCH_GENERIC_PHRASES) {
    text = text.replaceAll(phrase, " ");
  }
  const tokens = text
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .filter(
      (token) => token.length >= 2 && !PROVIDER_SWITCH_NOISE_TOKENS.has(token),
    );
  return tokens.join(" ");
}

/**
 * True when the two texts can be the same booking across a provider switch.
 * A typed bank id that disagrees (two REF slips) is never the same booking.
 * One empty/generic side, or leftover text that contains the other, is.
 */
function providerSwitchPayeesCompatible(left: string, right: string): boolean {
  if (payeeBookingIdentifiersConflict(left, right)) return false;
  const a = providerSwitchCounterpartyNorm(left);
  const b = providerSwitchCounterpartyNorm(right);
  if (!a || !b) return true;
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) {
    return true;
  }
  const leftTokens = a.split(" ").filter((token) => token.length >= 3);
  const rightTokens = b.split(" ").filter((token) => token.length >= 3);
  if (leftTokens.length > 0 && rightTokens.length > 0) {
    const [shorter, longerList] =
      leftTokens.length <= rightTokens.length
        ? [leftTokens, rightTokens]
        : [rightTokens, leftTokens];
    const longer = new Set(longerList);
    if (shorter.every((token) => longer.has(token))) return true;
  }
  return budgetActualsPayeesLookLikeSameBooking(left, right);
}

function cashAisRemintPairIsSlot(
  incomingHash: string,
  incomingPayee: string,
  row: BudgetActualsAisRemintStored,
): boolean {
  const incoming = parseBankAisCashImportHash(incomingHash);
  if (!incoming) return false;
  if (
    !isBankAisImportHash(incomingHash) ||
    isBankAisContentImportHash(incomingHash)
  ) {
    return false;
  }
  const incomingRemote = bankAisCashRemoteKey(incomingHash);
  if (!incomingRemote?.includes(":pa:")) return false;
  const storedHash = row.importHash?.trim() ?? "";
  if (!storedHash) return false;
  const stored = parseBankAisCashImportHash(storedHash);
  if (!stored) return false;
  const storedRemote = bankAisCashRemoteKey(storedHash);
  if (!storedRemote) return false;
  if (bankAisImportHashesAreRelated(incomingHash, storedHash)) return false;
  if (incoming.vendorTxId === stored.vendorTxId) return false;
  if (incomingRemote === storedRemote) return false;
  return budgetActualsPayeesLookLikeSameBooking(
    incomingPayee,
    budgetActualsBookingPayeeText(row),
  );
}

function storedProviderSwitchText(row: BudgetActualsAisRemintStored): string {
  return budgetActualsAisImportPayeeText(row);
}

/**
 * Cash AIS row from another provider on this identity (not depot `:sec:`,
 * not content hashes, not bank CSV). Same-provider remint stays separate.
 */
function providerSwitchRowIsSlot(
  incomingHash: string,
  matchPayee: string,
  incomingAccountId: string | null | undefined,
  row: BudgetActualsAisRemintStored,
): boolean {
  if (
    incomingAccountId &&
    row.accountId &&
    row.accountId !== incomingAccountId
  ) {
    return false;
  }
  const incoming = parseBankAisCashImportHash(incomingHash);
  const storedHash = row.importHash?.trim() ?? "";
  const stored = parseBankAisCashImportHash(storedHash);
  if (!incoming || !stored) return false;
  if (incoming.provider.toLowerCase() === stored.provider.toLowerCase()) {
    return false;
  }
  const storedText = storedProviderSwitchText(row);
  if (payeeBookingIdentifiersConflict(matchPayee, storedText)) return false;
  return providerSwitchPayeesCompatible(matchPayee, storedText);
}

/**
 * finAPI remints `account.id` and `transaction.id` on reconnect. Cousin skip
 * only aliases hash *shape* for the same vendor tx id, so a new PA + new tx
 * id inserts a second Istwert. Count those stored vendor-id rows that are a
 * different remote generation (not Giro vs savings with the same tx id, not
 * two coffees on the same PA).
 */
export function budgetActualsAisRemintSlotCount(input: {
  incomingHash: string;
  incomingPayee: string;
  existing: readonly BudgetActualsAisRemintStored[];
}): number {
  const incoming = parseBankAisCashImportHash(input.incomingHash);
  if (!incoming) return 0;
  if (
    !isBankAisImportHash(input.incomingHash) ||
    isBankAisContentImportHash(input.incomingHash)
  ) {
    return 0;
  }
  const incomingRemote = bankAisCashRemoteKey(input.incomingHash);
  if (!incomingRemote?.includes(":pa:")) return 0;
  let slots = 0;
  for (const row of input.existing) {
    if (cashAisRemintPairIsSlot(input.incomingHash, input.incomingPayee, row)) {
      slots += 1;
    }
  }
  return slots;
}

/**
 * Same-provider remint slots plus other-provider rows on this identity.
 * A row that satisfies both counts once, so one stored twin cannot skip two
 * incoming lines.
 */
function budgetActualsAisIdentityImportSlotCount(input: {
  incomingHash: string;
  incomingPayee: string;
  matchPayee?: string;
  incomingAccountId?: string | null;
  existing: readonly BudgetActualsAisRemintStored[];
}): number {
  const matchPayee = input.matchPayee ?? input.incomingPayee;
  let slots = 0;
  for (const row of input.existing) {
    if (
      input.incomingAccountId &&
      row.accountId &&
      row.accountId !== input.incomingAccountId
    ) {
      continue;
    }
    const remint = cashAisRemintPairIsSlot(
      input.incomingHash,
      input.incomingPayee,
      row,
    );
    const cross = providerSwitchRowIsSlot(
      input.incomingHash,
      matchPayee,
      input.incomingAccountId,
      row,
    );
    if (remint || cross) slots += 1;
  }
  return slots;
}

export function budgetActualsAisIdentityImportShouldSkip(input: {
  incomingHash: string;
  incomingPayee: string;
  matchPayee?: string;
  incomingAccountId?: string | null;
  existing: readonly BudgetActualsAisRemintStored[];
  matchedInBatch: number;
}): boolean {
  return budgetActualsShouldSkipFileAgainstAis({
    existingAisCount: budgetActualsAisIdentityImportSlotCount(input),
    matchedInBatch: input.matchedInBatch,
  });
}

/** Slot-consume remint extras so a third reconnect cannot multiply further. */
export function budgetActualsAisRemintShouldSkip(input: {
  incomingHash: string;
  incomingPayee: string;
  existing: readonly BudgetActualsAisRemintStored[];
  matchedInBatch: number;
}): boolean {
  return budgetActualsShouldSkipFileAgainstAis({
    existingAisCount: budgetActualsAisRemintSlotCount(input),
    matchedInBatch: input.matchedInBatch,
  });
}
