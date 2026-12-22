/**
 * Pure depot / securities mapping — Logbook only, never Istwerte.
 */

import type {
  RemoteHolding,
  RemoteSecuritiesTransaction,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import { BANK_AIS_DEPOT_TAPE_PREFIX } from "@/lib/captain/bank-ais/bank-ais-shared";
import { isImportedBankIdTicker } from "@/lib/captain/core/identity-shared";
import type { TransactionType } from "@/lib/captain/core/types";
import {
  normalizeSecurityNameKey,
  suggestCaptainTicker,
} from "@/lib/captain/import/import-symbol-resolve-shared";
import {
  normalizeInstrumentSymbol,
  parseOptionalIsin,
  parseOptionalWkn,
} from "@/lib/captain/pricing/instrument-shared";
import {
  knownIsinForSymbol,
  knownIsinForWkn,
  knownTickerForIsin,
  knownTickerForWkn,
  knownWknForSymbol,
} from "@/lib/captain/pricing/wkn-ticker-shared";

export const BANK_AIS_DEPOT_HASH_SCOPE = "sec";

export function generateBankAisDepotImportHash(
  provider: string,
  providerTxId: string,
  accountRef: string,
): string {
  const id = providerTxId.trim().slice(0, 100);
  const account = accountRef.trim().slice(0, 80);
  // Identity is provider + sec + vendor tx id. Account ref is only a scope —
  // alias prior encodings in skip if it ever changes (cash `PA:` lesson).
  return `bankais:${provider}:${BANK_AIS_DEPOT_HASH_SCOPE}:${account}:${id}`;
}

export type BankAisDepotImportHashParts = {
  provider: string;
  accountRef: string;
  vendorTxId: string;
};

const BANK_AIS_DEPOT_HASH_RE = new RegExp(
  `^bankais:([^:]+):${BANK_AIS_DEPOT_HASH_SCOPE}:(.+)$`,
);

/**
 * `bankais:{provider}:sec:{accountRef}:{vendorTxId}` — vendorTxId may contain
 * colons (`pos:9`). Split on `:pos:` when present, else the last colon.
 */
export function parseBankAisDepotImportHash(
  hash: string | null | undefined,
): BankAisDepotImportHashParts | null {
  const raw = hash?.trim() ?? "";
  const match = BANK_AIS_DEPOT_HASH_RE.exec(raw);
  if (!match?.[1] || !match[2]) return null;
  const rest = match[2];
  const posAt = rest.indexOf(":pos:");
  if (posAt >= 0) {
    const accountRef = rest.slice(0, posAt);
    const vendorTxId = rest.slice(posAt + 1);
    if (!accountRef || !vendorTxId) return null;
    return { provider: match[1], accountRef, vendorTxId };
  }
  const lastColon = rest.lastIndexOf(":");
  if (lastColon <= 0 || lastColon === rest.length - 1) return null;
  return {
    provider: match[1],
    accountRef: rest.slice(0, lastColon),
    vendorTxId: rest.slice(lastColon + 1),
  };
}

/** Same depot booking under any accountRef encoding (`441` vs `PA:441`). */
export function bankAisDepotCousinGroupKey(
  hash: string | null | undefined,
): string | null {
  const parsed = parseBankAisDepotImportHash(hash);
  if (!parsed) return null;
  return `${parsed.provider}:${BANK_AIS_DEPOT_HASH_SCOPE}:${parsed.vendorTxId}`;
}

export function bankAisDepotRelatedImportHashes(
  hash: string | null | undefined,
): string[] {
  const parsed = parseBankAisDepotImportHash(hash);
  if (!parsed || !hash) return hash ? [hash] : [];
  const related = new Set<string>([hash]);
  related.add(
    `bankais:${parsed.provider}:${BANK_AIS_DEPOT_HASH_SCOPE}:${parsed.vendorTxId}`,
  );
  if (parsed.accountRef.startsWith("PA:")) {
    const bare = parsed.accountRef.slice(3);
    if (bare) {
      related.add(
        `bankais:${parsed.provider}:${BANK_AIS_DEPOT_HASH_SCOPE}:${bare}:${parsed.vendorTxId}`,
      );
    }
  }
  return [...related];
}

function bankAisDepotPaAccountId(accountRef: string): string | null {
  const key = accountRef.trim().toUpperCase();
  if (!key.startsWith("PA:")) return null;
  const id = key.slice(3).trim();
  return id || null;
}

function bankAisDepotAccountRefKey(accountRef: string): string {
  return (
    bankAisDepotPaAccountId(accountRef) ?? accountRef.trim()
  ).toLowerCase();
}

export function bankAisDepotImportHashesAreRelated(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  const a = left?.trim() ?? "";
  const b = right?.trim() ?? "";
  if (!a || !b) return false;
  if (a === b) return true;
  const parsedA = parseBankAisDepotImportHash(a);
  const parsedB = parseBankAisDepotImportHash(b);
  if (!parsedA || !parsedB) return false;
  if (
    parsedA.provider !== parsedB.provider ||
    parsedA.vendorTxId !== parsedB.vendorTxId
  ) {
    return false;
  }
  return (
    bankAisDepotAccountRefKey(parsedA.accountRef) ===
    bankAisDepotAccountRefKey(parsedB.accountRef)
  );
}

export function bankAisDepotStoredHashSetHasCousin(
  incomingHash: string,
  storedHashes: Iterable<string>,
): boolean {
  for (const stored of storedHashes) {
    if (bankAisDepotImportHashesAreRelated(incomingHash, stored)) return true;
  }
  return false;
}

export function bankAisDepotIdentityKeys(input: {
  symbol: string;
  isin?: string | null;
  wkn?: string | null;
}): string[] {
  const keys = new Set<string>();
  const symbol = normalizeInstrumentSymbol(input.symbol);
  if (symbol) keys.add(symbol);
  const wkn = parseOptionalWkn(input.wkn) ?? knownWknForSymbol(symbol);
  const isin =
    parseOptionalIsin(input.isin) ??
    knownIsinForSymbol(symbol) ??
    knownIsinForWkn(wkn);
  if (isin) keys.add(isin);
  if (wkn) keys.add(wkn);
  const catalogTicker =
    knownTickerForWkn(wkn) ?? knownTickerForIsin(isin) ?? null;
  if (catalogTicker) keys.add(normalizeInstrumentSymbol(catalogTicker));
  return [...keys];
}

export type BankAisInstrumentIdentityRef = {
  symbol: string;
  name?: string | null;
  isin?: string | null;
  wkn?: string | null;
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Join a bank name onto an existing nickname when ISIN/WKN are missing.
 * "YPF D AP 10 SP.ADR 10" → YPF; requires a unique captain ticker token.
 */
export function captainTickersMatchingSecurityName(
  name: string | null | undefined,
  refs: ReadonlyArray<BankAisInstrumentIdentityRef>,
): string[] {
  const key = normalizeSecurityNameKey(name ?? "");
  if (!key) return [];
  const hits: string[] = [];
  const seen = new Set<string>();
  for (const ref of refs) {
    const symbol = normalizeInstrumentSymbol(ref.symbol);
    if (!symbol || isImportedBankIdTicker(symbol) || seen.has(symbol)) continue;
    const refName = normalizeSecurityNameKey(ref.name ?? "");
    const nameHit =
      refName.length >= 3 && (key.includes(refName) || refName.includes(key));
    const token = new RegExp(
      `(?:^|\\s)${escapeRegExp(symbol.toLowerCase())}(?:\\s|$)`,
    );
    if (nameHit || (symbol.length >= 3 && token.test(key))) {
      seen.add(symbol);
      hits.push(symbol);
    }
  }
  return hits;
}

/**
 * Reuse an existing captain nickname when ISIN or WKN already lives on an
 * instrument. Prefers a non-WKN/ISIN label so a later AIS row joins QCOM
 * instead of inventing 883121 next to it.
 */
export function captainTickerFromIdentityRefs(
  input: {
    isin?: string | null;
    wkn?: string | null;
    name?: string | null;
    symbol?: string | null;
  },
  refs: ReadonlyArray<BankAisInstrumentIdentityRef>,
): string | null {
  const isin = parseOptionalIsin(input.isin);
  const wkn = parseOptionalWkn(input.wkn);
  const hits: string[] = [];
  const seen = new Set<string>();
  const push = (raw: string) => {
    const symbol = normalizeInstrumentSymbol(raw);
    if (!symbol || seen.has(symbol)) return;
    seen.add(symbol);
    hits.push(symbol);
  };
  if (isin) {
    for (const ref of refs) {
      if (parseOptionalIsin(ref.isin) === isin) push(ref.symbol);
      if (knownIsinForSymbol(ref.symbol) === isin) push(ref.symbol);
    }
  }
  if (wkn) {
    for (const ref of refs) {
      if (parseOptionalWkn(ref.wkn) === wkn) push(ref.symbol);
      if (knownWknForSymbol(ref.symbol) === wkn) push(ref.symbol);
    }
  }
  const preferred = hits.find((symbol) => !isImportedBankIdTicker(symbol));
  if (preferred) return preferred;
  // Reuse a leftover WKN book rather than invent QCOM beside it.
  if (hits[0]) return hits[0];
  const nameHits = captainTickersMatchingSecurityName(input.name, refs);
  if (nameHits.length === 1) return nameHits[0] ?? null;
  return resolveBankAisDepotSymbol(input);
}

export function resolveBankAisDepotSymbol(input: {
  isin?: string | null;
  wkn?: string | null;
  name?: string | null;
  symbol?: string | null;
}): string | null {
  return suggestCaptainTicker(input);
}

export type BankAisDepotLogbookDraft = {
  symbol: string;
  name: string | null;
  transactionType: TransactionType;
  transactionDate: string;
  quantity: number;
  price: number | null;
  amount: number;
  currency: string;
  isin: string | null;
  wkn: string | null;
  importHash: string;
  notes: string | null;
};

function parseFinite(raw: string | null | undefined): number | null {
  if (raw == null) return null;
  const n = Number(String(raw).trim().replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function dateOnly(raw: string | null | undefined): string | null {
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(raw?.trim() ?? "");
  return match?.[1] ?? null;
}

export function bankAisDepotTransactionToLogbookDraft(
  tx: RemoteSecuritiesTransaction,
  input: { provider: string; accountRef: string },
): BankAisDepotLogbookDraft | null {
  const symbol = resolveBankAisDepotSymbol(tx);
  const quantity = parseFinite(tx.quantity);
  const amount = parseFinite(tx.amount);
  const transactionDate = dateOnly(tx.bookedOn);
  if (!symbol || quantity == null || amount == null || !transactionDate) {
    return null;
  }
  if (!(Math.abs(quantity) > 0) && tx.transactionType !== "dividend") {
    return null;
  }
  const qty =
    tx.transactionType === "dividend" && !(Math.abs(quantity) > 0)
      ? 1
      : quantity;
  const price = parseFinite(tx.price);
  return {
    symbol,
    name: tx.name?.trim() || null,
    transactionType: tx.transactionType,
    transactionDate,
    quantity: qty,
    price,
    amount: Math.abs(amount),
    currency: (tx.currency || "EUR").toUpperCase().slice(0, 3),
    isin: parseOptionalIsin(tx.isin),
    wkn: parseOptionalWkn(tx.wkn),
    importHash: generateBankAisDepotImportHash(
      input.provider,
      tx.externalId,
      input.accountRef,
    ),
    notes: tx.description?.trim() || null,
  };
}

export type BankAisDepotHoldingDraft = {
  symbol: string;
  name: string | null;
  quantity: number;
  avgCost: number | null;
  marketValue: number | null;
  currency: string | null;
  isin: string | null;
  wkn: string | null;
  asOf: string | null;
};

export function bankAisDepotHoldingToDraft(
  holding: RemoteHolding,
): BankAisDepotHoldingDraft | null {
  const symbol = resolveBankAisDepotSymbol(holding);
  const quantity = parseFinite(holding.quantity);
  if (!symbol || quantity == null || !(Math.abs(quantity) > 0)) return null;
  return {
    symbol,
    name: holding.name?.trim() || null,
    quantity,
    avgCost: parseFinite(holding.price),
    marketValue: parseFinite(holding.marketValue),
    currency: holding.currency?.trim().toUpperCase().slice(0, 3) || null,
    isin: parseOptionalIsin(holding.isin),
    wkn: parseOptionalWkn(holding.wkn),
    asOf: dateOnly(holding.asOf),
  };
}

/**
 * Opening Kauf from GET /securities when AIS sent no Depotumsätze.
 * Hash `pos:{id}` so a later booked trade can purge the snapshot.
 */
export function bankAisDepotHoldingToLogbookDraft(
  holding: RemoteHolding,
  input: { provider: string; accountRef: string },
): BankAisDepotLogbookDraft | null {
  const identity = bankAisDepotHoldingToDraft(holding);
  if (!identity) return null;
  const price =
    identity.avgCost ??
    (identity.marketValue != null && Math.abs(identity.quantity) > 0
      ? Math.abs(identity.marketValue / identity.quantity)
      : null);
  if (price == null || !(price > 0)) return null;
  const amount =
    identity.marketValue != null
      ? Math.abs(identity.marketValue)
      : Math.abs(identity.quantity * price);
  const asOf = identity.asOf ?? new Date().toISOString().slice(0, 10);
  const id = holding.externalId?.trim();
  if (!id) return null;
  return {
    symbol: identity.symbol,
    name: identity.name,
    transactionType: "buy",
    transactionDate: asOf,
    quantity: identity.quantity,
    price,
    amount,
    currency: identity.currency || "EUR",
    isin: identity.isin,
    wkn: identity.wkn,
    importHash: generateBankAisDepotImportHash(
      input.provider,
      `pos:${id}`,
      input.accountRef,
    ),
    notes: BANK_AIS_DEPOT_HOLDING_NOTE,
  };
}

/** Skip snapshots whose instrument is already on this depot (CSV / booked). */
export function bankAisDepotMayFillMissingLots(adapter: {
  holdingsFillMissingLots?: boolean;
}): boolean {
  return adapter.holdingsFillMissingLots === true;
}

export function bankAisDepotSnapshotIdsReplacedByImport(input: {
  snapshots: ReadonlyArray<{
    id: string;
    accountId: string;
    symbol: string;
    isin?: string | null;
    wkn?: string | null;
  }>;
  incoming: ReadonlyArray<{
    accountId: string;
    symbol: string;
    isin?: string | null;
    wkn?: string | null;
  }>;
}): string[] {
  const takenByAccount = new Map<string, Set<string>>();
  for (const row of input.incoming) {
    let keys = takenByAccount.get(row.accountId);
    if (!keys) {
      keys = new Set();
      takenByAccount.set(row.accountId, keys);
    }
    for (const key of bankAisDepotIdentityKeys(row)) keys.add(key);
  }
  const ids: string[] = [];
  for (const snap of input.snapshots) {
    const taken = takenByAccount.get(snap.accountId);
    if (!taken) continue;
    if (bankAisDepotIdentityKeys(snap).some((key) => taken.has(key))) {
      ids.push(snap.id);
    }
  }
  return ids;
}

export function bankAisDepotSnapshotFillsMissingBook(input: {
  snapshots: readonly BankAisDepotLogbookDraft[];
  booked: ReadonlyArray<{
    symbol: string;
    isin?: string | null;
    wkn?: string | null;
  }>;
}): BankAisDepotLogbookDraft[] {
  const taken = new Set<string>();
  for (const row of input.booked) {
    for (const key of bankAisDepotIdentityKeys(row)) taken.add(key);
  }
  const out: BankAisDepotLogbookDraft[] = [];
  for (const snap of input.snapshots) {
    const keys = bankAisDepotIdentityKeys(snap);
    if (keys.some((key) => taken.has(key))) continue;
    out.push(snap);
    for (const key of keys) taken.add(key);
  }
  return out;
}

export const BANK_AIS_DEPOT_HOLDING_NOTE = "Open Banking depot";

export function isBankAisDepotHoldingSnapshotNote(
  notes: string | null | undefined,
): boolean {
  return (notes ?? "").trim() === BANK_AIS_DEPOT_HOLDING_NOTE;
}

/** Leftover synthetic Kauf hashes (`…:sec:{account}:pos:{id}`). */
export function isBankAisDepotHoldingSnapshotHash(
  hash: string | null | undefined,
): boolean {
  const vendorTxId = parseBankAisDepotImportHash(hash)?.vendorTxId ?? "";
  return vendorTxId.startsWith("pos:");
}

export type BankAisDepotHolenTapeKind =
  | "ok"
  | "rebuild_failed"
  | "unmapped"
  | "positions_filled"
  | "positions_only"
  | "empty";

export type BankAisDepotHolenLastErrorInput = {
  rebuildFailed: boolean;
  unmapped: number;
  mappedTxCount: number;
  snapshotFilled?: number;
  vendorRowCount?: number;
  vendorHoldingCount?: number;
  vendorMiss?: boolean;
};

export function bankAisDepotHolenTapeKind(
  input: BankAisDepotHolenLastErrorInput,
): BankAisDepotHolenTapeKind {
  if (input.rebuildFailed) return "rebuild_failed";
  if (input.unmapped > 0 && input.mappedTxCount === 0) return "unmapped";
  if ((input.snapshotFilled ?? 0) > 0) return "positions_filled";
  if (input.mappedTxCount > 0) return "ok";
  if ((input.vendorHoldingCount ?? 0) > 0) return "positions_only";
  return "empty";
}

export { BANK_AIS_DEPOT_TAPE_PREFIX };

export type BankAisDepotTapeNoteKind =
  | "rebuild_failed"
  | "unmapped"
  | "positions_filled"
  | "positions_only"
  | "positions_only_miss"
  | "empty";

const BANK_AIS_DEPOT_TAPE_LEGACY: Record<BankAisDepotTapeNoteKind, string> = {
  rebuild_failed:
    "Depot trades were fetched but holdings did not rebuild. Try again.",
  unmapped:
    "The bank sent depot rows Westara could not map. File import stays available.",
  positions_filled:
    "Holdings booked from this bank. No trades — sells, fees and tax are missing here. CSV stays available for this depot",
  positions_only:
    "This bank shows holdings but sent no trades. CSV stays available for this depot",
  positions_only_miss:
    "This bank shows holdings but did not return trades. CSV stays available for this depot",
  empty: "This bank sent no trades. Try Fetch again or CSV for this depot",
};

const BANK_AIS_DEPOT_TAPE_DE: Record<BankAisDepotTapeNoteKind, string> = {
  rebuild_failed:
    "Depotumsätze wurden geholt, Depotbestand aber nicht neu aufgebaut. Erneut versuchen",
  unmapped:
    "Die Bank hat Depotzeilen geliefert, die Westara nicht zuordnen konnte. Datei-Import bleibt verfügbar",
  positions_filled:
    "Depotbestand übernommen. Diese Bank hat keine Depotumsätze geliefert — Verkäufe, Spesen und Steuern fehlen hier. CSV bleibt für dieses Depot verfügbar",
  positions_only:
    "Diese Bank zeigt Depotbestand, hat aber keine Depotumsätze geliefert. CSV bleibt für dieses Depot verfügbar",
  positions_only_miss:
    "Diese Bank zeigt Depotbestand, hat aber keine Depotumsätze geliefert. CSV bleibt für dieses Depot verfügbar",
  empty:
    "Diese Bank hat keine Depotumsätze geliefert. Holen erneut versuchen oder CSV für dieses Depot",
};

export function bankAisDepotHolenLastError(
  input: BankAisDepotHolenLastErrorInput,
): string | null {
  const tape = bankAisDepotHolenTapeKind(input);
  if (tape === "ok") return null;
  const kind: BankAisDepotTapeNoteKind =
    tape === "positions_only" && input.vendorMiss
      ? "positions_only_miss"
      : tape;
  return `${BANK_AIS_DEPOT_TAPE_PREFIX}${kind}`;
}

const BANK_AIS_DEPOT_TAPE_ENGLISH_ALIASES: Partial<
  Record<BankAisDepotTapeNoteKind, readonly string[]>
> = {
  positions_filled: [
    "Open lots booked from bank positions. AIS sent no depot trades — closed trades (sells) are missing. File import stays available.",
    "Open lots booked from bank positions. The bank sent no depot trades — closed trades, fees and tax are missing. File import stays available",
    "Depot holdings booked from the bank. No Depotumsätze — closed trades, fees and tax are missing. File import stays available",
    "Depot holdings booked from this bank. No Depotumsätze — closed trades, fees and tax are missing here. CSV stays available for this depot",
  ],
  positions_only: [
    "The bank shows open depot positions but sent no securities bookings. File import stays available.",
    "The bank shows open depot positions but sent no securities bookings. File import stays available",
    "The bank shows Depotbestand but sent no Depotumsätze. File import stays available",
    "This bank shows Depotbestand but sent no Depotumsätze. CSV stays available for this depot",
  ],
  positions_only_miss: [
    "The bank shows open depot positions but AIS did not return depot bookings. File import stays available.",
    "The bank shows open depot positions but did not return depot bookings. File import stays available",
    "The bank shows Depotbestand but did not return Depotumsätze. File import stays available",
    "This bank shows Depotbestand but did not return Depotumsätze. CSV stays available for this depot",
  ],
  empty: [
    "The bank sent no depot trades. Try Holen again or file import.",
    "The bank sent no depot trades. Try Holen again or file import",
    "The bank sent no Depotumsätze. Try Holen again or file import",
    "This bank sent no Depotumsätze. Try Holen again or CSV for this depot",
  ],
};

function parseBankAisDepotTapePart(
  raw: string,
): BankAisDepotTapeNoteKind | null {
  if (!raw) return null;
  if (raw.startsWith(BANK_AIS_DEPOT_TAPE_PREFIX)) {
    const kind = raw.slice(BANK_AIS_DEPOT_TAPE_PREFIX.length).trim();
    if (kind in BANK_AIS_DEPOT_TAPE_LEGACY) {
      return kind as BankAisDepotTapeNoteKind;
    }
    return null;
  }
  for (const [kind, english] of Object.entries(BANK_AIS_DEPOT_TAPE_LEGACY)) {
    if (raw === english) return kind as BankAisDepotTapeNoteKind;
  }
  for (const [kind, aliases] of Object.entries(
    BANK_AIS_DEPOT_TAPE_ENGLISH_ALIASES,
  )) {
    if (aliases?.includes(raw)) return kind as BankAisDepotTapeNoteKind;
  }
  return null;
}

export function parseBankAisDepotTapeLastError(
  lastError: string | null | undefined,
): BankAisDepotTapeNoteKind | null {
  const raw = lastError?.trim() ?? "";
  if (!raw) return null;
  for (const part of raw.split("|")) {
    const kind = parseBankAisDepotTapePart(part.trim());
    if (kind) return kind;
  }
  return null;
}

export function bankAisIsDepotTapeLastError(
  lastError: string | null | undefined,
): boolean {
  return parseBankAisDepotTapeLastError(lastError) != null;
}

/** Localized Holen tape note. Other locales keep English. */
export function bankAisDepotTapeDisplayNote(
  lastError: string | null | undefined,
  locale: string | null | undefined,
): string | null {
  const kind = parseBankAisDepotTapeLastError(lastError);
  if (!kind) return null;
  const lang = locale?.trim().toLowerCase().split("-")[0];
  if (lang === "de") return BANK_AIS_DEPOT_TAPE_DE[kind];
  return BANK_AIS_DEPOT_TAPE_LEGACY[kind];
}

const BANK_AIS_DEPOT_TAPE_NOTE_KINDS: readonly BankAisDepotTapeNoteKind[] = [
  "rebuild_failed",
  "unmapped",
  "positions_filled",
  "positions_only",
  "positions_only_miss",
  "empty",
];

export function parseBankAisDepotTapeKind(
  raw: string | null | undefined,
): BankAisDepotTapeNoteKind | null {
  const kind = raw?.trim() ?? "";
  return BANK_AIS_DEPOT_TAPE_NOTE_KINDS.includes(
    kind as BankAisDepotTapeNoteKind,
  )
    ? (kind as BankAisDepotTapeNoteKind)
    : null;
}

/** Positions / empty tape — not a broken link; the book is incomplete. */
export function bankAisDepotTapeIsIncompleteHistory(
  kind: BankAisDepotTapeNoteKind | null | undefined,
): boolean {
  return (
    kind === "positions_filled" ||
    kind === "positions_only" ||
    kind === "positions_only_miss" ||
    kind === "empty"
  );
}

export function mergeBankAisDepotTapeKind(
  current: BankAisDepotTapeNoteKind | null,
  next: BankAisDepotTapeNoteKind | null,
): BankAisDepotTapeNoteKind | null {
  if (next && bankAisDepotTapeIsIncompleteHistory(next)) return next;
  if (current && bankAisDepotTapeIsIncompleteHistory(current)) return current;
  return next ?? current;
}

export function bankAisDepotTapeFromConnections(
  connections: ReadonlyArray<{
    remoteKind?: string | null;
    lastError?: string | null;
  }>,
): BankAisDepotTapeNoteKind | null {
  return bankAisDepotTapeNoteModel(connections)?.kind ?? null;
}

export type BankAisDepotTapeHostRow = {
  remoteKind?: string | null;
  lastError?: string | null;
  status?: string | null;
  institutionName?: string | null;
  remoteDisplayName?: string | null;
};

export type BankAisDepotTapeNoteModel = {
  kind: BankAisDepotTapeNoteKind;
  hosts: string[];
  otherDepotsOk: boolean;
};

export function bankAisDepotTapeHostLabel(row: {
  institutionName?: string | null;
  remoteDisplayName?: string | null;
}): string {
  const bank = row.institutionName?.trim() ?? "";
  const product = row.remoteDisplayName?.trim() ?? "";
  if (bank && product && product.toLowerCase() !== bank.toLowerCase()) {
    return `${bank} · ${product}`;
  }
  return bank || product;
}

const TAPE_HOST_LIST_CAP = 2;

export function formatBankAisDepotTapeHosts(
  hosts: readonly string[],
  moreTemplate: string,
): string {
  const unique: string[] = [];
  for (const raw of hosts) {
    const host = raw.trim();
    if (!host || unique.includes(host)) continue;
    unique.push(host);
  }
  if (unique.length === 0) return "";
  if (unique.length <= TAPE_HOST_LIST_CAP) return unique.join(", ");
  const extra = unique.length - TAPE_HOST_LIST_CAP;
  const more = moreTemplate.replace(/\{count\}/g, String(extra));
  return `${unique.slice(0, TAPE_HOST_LIST_CAP).join(", ")} · ${more}`;
}

export function bankAisDepotTapeNoteModel(
  connections: readonly BankAisDepotTapeHostRow[],
): BankAisDepotTapeNoteModel | null {
  let kind: BankAisDepotTapeNoteKind | null = null;
  const hosts: string[] = [];
  let otherDepotsOk = false;
  for (const row of connections) {
    if (row.remoteKind !== "depot") continue;
    if (row.status === "revoked" || row.status === "pending") continue;
    const tape = parseBankAisDepotTapeLastError(row.lastError);
    if (tape && bankAisDepotTapeIsIncompleteHistory(tape)) {
      kind = mergeBankAisDepotTapeKind(kind, tape);
      const label = bankAisDepotTapeHostLabel(row);
      if (label && !hosts.includes(label)) hosts.push(label);
      continue;
    }
    if (row.status === "linked" && !tape) otherDepotsOk = true;
  }
  if (!kind || !bankAisDepotTapeIsIncompleteHistory(kind)) return null;
  return { kind, hosts, otherDepotsOk };
}

export type BankAisDepotTapeNoteCopy = {
  filledOne: string;
  filledMany: string;
  onlyOne: string;
  onlyMany: string;
  emptyOne: string;
  emptyMany: string;
  othersOk: string;
  hostsMore: string;
  hostFallback: string;
};

export function formatBankAisDepotTapeNote(
  model: BankAisDepotTapeNoteModel,
  copy: BankAisDepotTapeNoteCopy,
): string {
  const listed = formatBankAisDepotTapeHosts(model.hosts, copy.hostsMore);
  const hosts = listed || copy.hostFallback;
  const many = model.hosts.length > 1;
  let template: string;
  switch (model.kind) {
    case "empty":
      template = many ? copy.emptyMany : copy.emptyOne;
      break;
    case "positions_filled":
      template = many ? copy.filledMany : copy.filledOne;
      break;
    default:
      template = many ? copy.onlyMany : copy.onlyOne;
      break;
  }
  const note = template.replace(/\{hosts\}/g, hosts);
  if (model.otherDepotsOk) return `${note} · ${copy.othersOk}`;
  return note;
}
