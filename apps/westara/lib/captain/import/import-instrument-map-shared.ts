/**
 * Pure instrument identity mapping for logbook import.
 * ISIN/WKN identify the security; Ticker (symbol) is the captain's portfolio label.
 */

import type {
  ImportRowManifestEntry,
  ParsedTransaction,
} from "@/lib/captain/core/types";
import { isNewImportRowForAccount } from "@/lib/captain/import/import-confirm-focus-shared";
import type { ImportGateReason } from "@/lib/captain/import/import-copy-loader";
import { buildImportHashFields } from "@/lib/captain/import/import-parser-shared";
import {
  type HoldingSymbolRef,
  remapParsedTransactionSymbol,
  resolveTransactionSymbol,
} from "@/lib/captain/import/import-symbol-resolve-shared";
import { publishedIsinForInstrument } from "@/lib/captain/pricing/instrument-identifiers";
import {
  normalizeInstrumentSymbol,
  parseOptionalIsin,
  parseOptionalWkn,
} from "@/lib/captain/pricing/instrument-shared";
import { classifyIdentifier } from "@/lib/captain/pricing/pricing-ticker-shared";
import {
  knownPricingTickerForSymbol,
  knownPricingTickerForWkn,
  knownTickerForIsin,
  knownTickerForWkn,
  knownWknForSymbol,
} from "@/lib/captain/pricing/wkn-ticker-shared";

/** identityKey → captain ticker (portfolio symbol). */
export type TransactionInstrumentMapping = Record<string, string>;

export type ImportInstrumentMatchKind =
  | "existing"
  | "new"
  | "provisional_id"
  | "ambiguous";

export type ImportInstrumentMapProposal = {
  /** Stable key for form mapping (isin:… | wkn:… | sym:…). */
  identityKey: string;
  bankSymbol: string;
  name: string | null;
  isin: string | null;
  wkn: string | null;
  proposedTicker: string;
  /**
   * Seeded Price listing when catalog knows the feed code
   * (shown under “Your symbol” — not editable on this step).
   */
  proposedPricingTicker: string | null;
  matchKind: ImportInstrumentMatchKind;
  /** Existing portfolio symbols when match is ambiguous or candidates exist. */
  candidates: string[];
  tradeCount: number;
  /** True when proposed ticker differs from bank/raw symbol. */
  remapped: boolean;
  remapSource?: string;
};

/**
 * Promote ISIN/WKN out of the portfolio symbol when dedicated fields are empty.
 * Keeps identity keys stable after auto-remap rewrites symbol → captain ticker.
 */
export function stampInstrumentIdsFromFields(input: {
  symbol: string;
  isin?: string | null;
  wkn?: string | null;
}): { isin: string | null; wkn: string | null } {
  let isin = parseOptionalIsin(input.isin ?? undefined);
  let wkn = parseOptionalWkn(input.wkn ?? undefined);
  const sym = normalizeInstrumentSymbol(input.symbol);
  if (!isin) {
    const fromSym = parseOptionalIsin(sym);
    if (fromSym) isin = fromSym;
  }
  if (!wkn) {
    const kind = classifyIdentifier(sym);
    if (kind === "wkn") {
      wkn = parseOptionalWkn(sym);
    }
  }
  if (!wkn) wkn = knownWknForSymbol(sym);
  isin = publishedIsinForInstrument({ isin, wkn, symbol: sym });
  return { isin: isin ?? null, wkn: wkn ?? null };
}

export function instrumentIdentityKey(input: {
  isin?: string | null;
  wkn?: string | null;
  symbol: string;
}): string {
  const stamped = stampInstrumentIdsFromFields(input);
  if (stamped.isin) return `isin:${stamped.isin}`;
  if (stamped.wkn) return `wkn:${stamped.wkn}`;
  const sym = normalizeInstrumentSymbol(input.symbol);
  return `sym:${sym || "UNKNOWN"}`;
}

export function groupImportTransactionsByIdentity(
  transactions: ReadonlyArray<
    Pick<ParsedTransaction, "symbol" | "name" | "isin" | "wkn">
  >,
): Array<{
  identityKey: string;
  bankSymbol: string;
  name: string | null;
  isin: string | null;
  wkn: string | null;
  tradeCount: number;
}> {
  type Acc = {
    identityKey: string;
    bankSymbol: string;
    name: string | null;
    isin: string | null;
    wkn: string | null;
    tradeCount: number;
  };
  const byKey = new Map<string, Acc>();

  for (const tx of transactions) {
    const bankSymbol = normalizeInstrumentSymbol(tx.symbol) || tx.symbol;
    const stamped = stampInstrumentIdsFromFields({
      symbol: bankSymbol,
      isin: tx.isin,
      wkn: tx.wkn,
    });
    const key = instrumentIdentityKey({
      isin: stamped.isin,
      wkn: stamped.wkn,
      symbol: bankSymbol,
    });
    const existing = byKey.get(key);
    if (existing) {
      existing.tradeCount += 1;
      if (!existing.name && tx.name?.trim()) {
        existing.name = tx.name.trim();
      }
      if (!existing.isin && stamped.isin) existing.isin = stamped.isin;
      if (!existing.wkn && stamped.wkn) existing.wkn = stamped.wkn;
      if (
        looksLikeSecurityId(existing.bankSymbol) &&
        !looksLikeSecurityId(bankSymbol)
      ) {
        existing.bankSymbol = bankSymbol;
      }
      continue;
    }
    byKey.set(key, {
      identityKey: key,
      bankSymbol,
      name: tx.name?.trim() || null,
      isin: stamped.isin,
      wkn: stamped.wkn,
      tradeCount: 1,
    });
  }

  return [...byKey.values()].sort((a, b) =>
    a.bankSymbol.localeCompare(b.bankSymbol),
  );
}

/**
 * Propose captain tickers for each identity group using existing holdings/instruments.
 */
export function proposeInstrumentMapping(
  transactions: ReadonlyArray<
    Pick<ParsedTransaction, "symbol" | "name" | "isin" | "wkn" | "accountName">
  >,
  refs: HoldingSymbolRef[],
): ImportInstrumentMapProposal[] {
  const groups = groupImportTransactionsByIdentity(transactions);
  // Prefer first account name seen per identity for account-scoped name match.
  const accountByKey = new Map<string, string>();
  for (const tx of transactions) {
    const key = instrumentIdentityKey(tx);
    if (!accountByKey.has(key) && tx.accountName?.trim()) {
      accountByKey.set(key, tx.accountName.trim());
    }
  }

  return groups.map((group) => {
    const accountName = accountByKey.get(group.identityKey);
    const resolved = resolveTransactionSymbol({
      symbolRaw: group.bankSymbol,
      nameRaw: group.name ?? undefined,
      isinRaw: group.isin ?? undefined,
      wknRaw: group.wkn ?? undefined,
      accountName,
      holdings: refs,
    });

    // Catalogued WKN → captain ticker (same map as Price listing seed).
    // Holdings/name still win when resolve already remapped.
    const catalogTicker = catalogTickerForGroup(group);

    if (!resolved.ok) {
      const candidates = resolved.candidates;
      if (candidates.length > 1) {
        return withPricingSeed({
          ...group,
          proposedTicker: group.bankSymbol,
          matchKind: "ambiguous" as const,
          candidates,
          remapped: false,
        });
      }
      if (catalogTicker) {
        return withPricingSeed({
          ...group,
          proposedTicker: catalogTicker,
          matchKind: "existing" as const,
          candidates,
          remapped: true,
          remapSource: "wkn_catalog",
        });
      }
      const provisional = looksLikeSecurityId(group.bankSymbol);
      return withPricingSeed({
        ...group,
        proposedTicker: group.bankSymbol,
        matchKind: provisional ? "provisional_id" : "new",
        candidates,
        remapped: false,
      });
    }

    let proposed = resolved.symbol;
    let remapped =
      resolved.symbol !== group.bankSymbol.trim().toUpperCase() &&
      resolved.symbol !== group.bankSymbol;
    let remapSource = remapped ? resolved.source : undefined;

    // Still a bank ID after resolve (no holdings hit) — upgrade via catalog.
    if (looksLikeSecurityId(proposed) && catalogTicker) {
      proposed = catalogTicker;
      remapped = true;
      remapSource = "wkn_catalog";
    }

    const provisional =
      !remapped &&
      looksLikeSecurityId(proposed) &&
      resolved.source === "column";

    return withPricingSeed({
      ...group,
      proposedTicker: proposed,
      matchKind: remapped
        ? "existing"
        : provisional
          ? "provisional_id"
          : resolved.suggested
            ? "existing"
            : "new",
      candidates: [],
      remapped,
      remapSource,
    });
  });
}

/** Captain ticker from known German WKN catalog (identity group WKN or bank symbol). */
function catalogTickerForGroup(group: {
  bankSymbol: string;
  wkn: string | null;
  isin?: string | null;
}): string | null {
  const fromField = group.wkn ? knownTickerForWkn(group.wkn) : null;
  if (fromField) return fromField;
  if (group.isin) {
    const fromIsin = knownTickerForIsin(group.isin);
    if (fromIsin) return fromIsin;
  }
  const kind = classifyIdentifier(group.bankSymbol);
  if (kind === "wkn") return knownTickerForWkn(group.bankSymbol);
  if (kind === "isin") return knownTickerForIsin(group.bankSymbol);
  return null;
}

/** Catalog Price listing seed for import map chrome (null when unknown). */
function proposedPricingTickerFor(
  proposedTicker: string,
  wkn: string | null,
): string | null {
  return (
    knownPricingTickerForWkn(wkn) ||
    knownPricingTickerForSymbol(proposedTicker) ||
    null
  );
}

function withPricingSeed(
  proposal: Omit<ImportInstrumentMapProposal, "proposedPricingTicker">,
): ImportInstrumentMapProposal {
  return {
    ...proposal,
    proposedPricingTicker: proposedPricingTickerFor(
      proposal.proposedTicker,
      proposal.wkn,
    ),
  };
}

function looksLikeSecurityId(symbol: string): boolean {
  const kind = classifyIdentifier(symbol);
  return kind === "isin" || kind === "wkn";
}

export type InstrumentMapFocus = {
  /** New, provisional, or ambiguous — the captain may still set a ticker. */
  decide: ImportInstrumentMapProposal[];
  /** Already in the book. No symbol field. */
  known: ImportInstrumentMapProposal[];
};

function rowWillImport(
  entry: ImportRowManifestEntry,
  accountId: string | null,
): boolean {
  if (entry.sheet !== "transactions") return false;
  if (accountId) return isNewImportRowForAccount(entry, accountId);
  return (
    entry.willImport &&
    entry.status !== "skipped" &&
    entry.status !== "suspicious"
  );
}

/**
 * Symbol step follows the trades that will be booked.
 * A name already in the book stays out of the editor. A security that
 * only appears on skipped rows is left out entirely.
 */
export function focusInstrumentMapProposals(input: {
  proposals: readonly ImportInstrumentMapProposal[];
  entries: readonly ImportRowManifestEntry[] | undefined;
  accountId: string | null;
}): InstrumentMapFocus {
  const entries = input.entries ?? [];
  const counts = new Map<string, number>();
  let stamped = false;
  for (const entry of entries) {
    if (entry.sheet !== "transactions" || !entry.identityKey) continue;
    stamped = true;
    if (!rowWillImport(entry, input.accountId)) continue;
    counts.set(entry.identityKey, (counts.get(entry.identityKey) ?? 0) + 1);
  }

  const decide: ImportInstrumentMapProposal[] = [];
  const known: ImportInstrumentMapProposal[] = [];
  for (const proposal of input.proposals) {
    const count = counts.get(proposal.identityKey);
    if (stamped && (count == null || count === 0)) continue;
    const next = {
      ...proposal,
      tradeCount: count ?? proposal.tradeCount,
    };
    if (proposal.matchKind === "existing") known.push(next);
    else decide.push(next);
  }
  return { decide, known };
}

/** Default mapping from proposals (identityKey → proposedTicker). */
export function defaultInstrumentMappingFromProposals(
  proposals: ReadonlyArray<ImportInstrumentMapProposal>,
): TransactionInstrumentMapping {
  const mapping: TransactionInstrumentMapping = {};
  for (const p of proposals) {
    if (p.matchKind === "ambiguous") continue;
    if (p.proposedTicker) mapping[p.identityKey] = p.proposedTicker;
  }
  return mapping;
}

function rebuildTxHashFields(
  tx: ParsedTransaction,
  symbol: string,
): Pick<ParsedTransaction, "importHash" | "importHashLegacy" | "externalRef"> {
  const qtyAbs = Math.abs(Number(tx.quantity));
  const fields = buildImportHashFields({
    date: tx.transactionDate,
    account: tx.accountName,
    symbol,
    type: tx.transactionType,
    qty: Number.isFinite(qtyAbs) ? qtyAbs : 0,
    price: tx.price,
    externalRef: tx.externalRef,
  });
  // Always clear legacy when rebuild omits it — avoid stale pre-remap hashes.
  return {
    importHash: fields.importHash,
    importHashLegacy: fields.importHashLegacy,
    externalRef: fields.externalRef ?? tx.externalRef,
  };
}

/**
 * Apply captain ticker mapping to transactions. Rebuilds import hashes when symbol changes.
 */
export function applyInstrumentMapping(
  transactions: ParsedTransaction[],
  mapping: TransactionInstrumentMapping,
): ParsedTransaction[] {
  if (Object.keys(mapping).length === 0) return transactions;

  return transactions.map((tx) => {
    const stamped = stampInstrumentIdsFromFields(tx);
    const withIds: ParsedTransaction = {
      ...tx,
      isin: stamped.isin ?? tx.isin,
      wkn: stamped.wkn ?? tx.wkn,
    };
    const key = instrumentIdentityKey(withIds);
    const target = mapping[key]?.trim();
    if (!target) return withIds;
    const nextSymbol =
      normalizeInstrumentSymbol(target) || target.toUpperCase();
    if (nextSymbol === normalizeInstrumentSymbol(withIds.symbol))
      return withIds;

    return {
      ...withIds,
      symbol: nextSymbol,
      symbolInferredFrom: withIds.symbolInferredFrom ?? withIds.symbol,
      // Drop prior legacy hash explicitly before rebuild.
      importHashLegacy: undefined,
      ...rebuildTxHashFields(withIds, nextSymbol),
    };
  });
}

/**
 * Remap all transaction symbols against holdings/instrument refs (ISIN/WKN/name).
 * Shared by preview and commit so symbols stay consistent.
 * Stamps ISIN/WKN from the bank symbol so identity keys survive the rewrite.
 */
export function remapParsedTransactionsWithRefs(
  transactions: ParsedTransaction[],
  refs: HoldingSymbolRef[],
): ParsedTransaction[] {
  if (transactions.length === 0) return transactions;

  return transactions.map((tx) => {
    const stamped = stampInstrumentIdsFromFields(tx);
    const withIds: ParsedTransaction = {
      ...tx,
      isin: stamped.isin ?? tx.isin,
      wkn: stamped.wkn ?? tx.wkn,
    };

    // Always run remap — even with empty holdings refs the WKN catalog can
    // upgrade bank IDs (722713→MSTR). Skipping when refs=[] left catalog dead.
    const remapped = remapParsedTransactionSymbol(
      {
        symbol: withIds.symbol,
        name: withIds.name,
        isin: withIds.isin,
        wkn: withIds.wkn,
        accountName: withIds.accountName,
      },
      refs,
    );
    if (!remapped.remapped) return withIds;

    return {
      ...withIds,
      symbol: remapped.symbol,
      // Keep stamped ISIN/WKN even after symbol becomes captain ticker.
      isin: withIds.isin,
      wkn: withIds.wkn,
      symbolInferredFrom:
        remapped.symbolInferredFrom ?? withIds.symbolInferredFrom,
      importHashLegacy: undefined,
      ...rebuildTxHashFields(withIds, remapped.symbol),
    };
  });
}

/**
 * Instrument step of an import commit: auto-remap via refs, then default
 * proposals + captain overrides. Persist and the per-depot preview both run
 * this so stored hashes and preview hashes use the same ticker.
 */
export function remapImportTransactionsForCommit(
  accountMapped: ParsedTransaction[],
  refs: HoldingSymbolRef[],
  captainMapping?: TransactionInstrumentMapping,
): ParsedTransaction[] {
  const proposals = proposeInstrumentMapping(accountMapped, refs);
  const autoRemapped = remapParsedTransactionsWithRefs(accountMapped, refs);
  return applyInstrumentMapping(autoRemapped, {
    ...defaultInstrumentMappingFromProposals(proposals),
    ...(captainMapping ?? {}),
  });
}

export function instrumentMapNeedsUserInput(
  proposals: ReadonlyArray<ImportInstrumentMapProposal>,
  mapping: TransactionInstrumentMapping,
): boolean {
  return proposals.some((p) => {
    if (p.matchKind !== "ambiguous") return false;
    const picked = mapping[p.identityKey]?.trim();
    return !picked;
  });
}

export function isInstrumentMappingComplete(
  proposals: ReadonlyArray<ImportInstrumentMapProposal>,
  mapping: TransactionInstrumentMapping,
): boolean {
  return proposals.every((p) => {
    if (p.matchKind !== "ambiguous") return true;
    const picked = mapping[p.identityKey]?.trim();
    return Boolean(picked);
  });
}

export function parseTransactionInstrumentMappingInput(
  raw: FormDataEntryValue | null,
): TransactionInstrumentMapping | null {
  if (raw == null || raw === "") return null;
  if (typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const mapping: TransactionInstrumentMapping = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof key !== "string" || typeof value !== "string") continue;
      if (!key || !value.trim()) continue;
      mapping[key] = value.trim();
    }
    return Object.keys(mapping).length > 0 ? mapping : null;
  } catch {
    return null;
  }
}

function bookableInstrumentKeys(
  entries: readonly ImportRowManifestEntry[] | null | undefined,
  accountId: string | null,
): ReadonlySet<string> | null {
  if (!entries) return null;
  const keys = new Set<string>();
  let stamped = false;
  for (const entry of entries) {
    if (entry.sheet !== "transactions" || !entry.identityKey) continue;
    stamped = true;
    if (!rowWillImport(entry, accountId)) continue;
    keys.add(entry.identityKey);
  }
  return stamped ? keys : null;
}

export function transactionInstrumentMappingGate(
  importsTransactions: boolean,
  proposals: ReadonlyArray<ImportInstrumentMapProposal> | undefined,
  mapping: TransactionInstrumentMapping,
  scope?: {
    entries?: readonly ImportRowManifestEntry[] | null;
    accountId?: string | null;
  },
): { ok: boolean; reason?: ImportGateReason } {
  if (!importsTransactions || !proposals?.length) {
    return { ok: true };
  }

  const bookable = bookableInstrumentKeys(
    scope?.entries,
    scope?.accountId ?? null,
  );
  const ambiguous = proposals.filter((p) => {
    if (p.matchKind !== "ambiguous") return false;
    if (bookable && !bookable.has(p.identityKey)) return false;
    return true;
  });
  if (ambiguous.length === 0) return { ok: true };

  const pending = ambiguous.filter((p) => !mapping[p.identityKey]?.trim());
  if (pending.length === 0) return { ok: true };

  const sample = pending
    .slice(0, 3)
    .map((p) => p.name || p.bankSymbol)
    .join(", ");
  const more = pending.length > 3 ? pending.length - 3 : 0;

  return {
    ok: false,
    reason: {
      key: "resolveAmbiguousInstruments",
      params: {
        sample,
        suffix: more > 0 ? ` (+${more})` : "",
      },
    },
  };
}

/** Candidate tickers for UI picker (existing refs + proposed). */
export function listInstrumentTickerOptions(
  refs: HoldingSymbolRef[],
  proposals: ReadonlyArray<ImportInstrumentMapProposal>,
): string[] {
  const set = new Set<string>();
  for (const r of refs) {
    const s = normalizeInstrumentSymbol(r.symbol);
    if (s) set.add(s);
  }
  for (const p of proposals) {
    if (p.proposedTicker) set.add(normalizeInstrumentSymbol(p.proposedTicker));
    for (const c of p.candidates) {
      const s = normalizeInstrumentSymbol(c);
      if (s) set.add(s);
    }
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

/**
 * Display ticker for a review row after captain instrument-map overrides.
 * Falls back to the server-resolved ticker when the identity is unmapped.
 */
export function displayTickerForManifestEntry(
  entry: {
    ticker?: string;
    identityKey?: string;
    isin?: string;
    wkn?: string;
  },
  mapping: TransactionInstrumentMapping | undefined,
): string {
  if (mapping && entry.identityKey) {
    const override = mapping[entry.identityKey]?.trim();
    if (override) return normalizeInstrumentSymbol(override) || override;
  }
  if (mapping && (entry.isin || entry.wkn || entry.ticker)) {
    const key = instrumentIdentityKey({
      isin: entry.isin,
      wkn: entry.wkn,
      symbol: entry.ticker ?? "",
    });
    const override = mapping[key]?.trim();
    if (override) return normalizeInstrumentSymbol(override) || override;
  }
  return entry.ticker?.trim() || "—";
}
