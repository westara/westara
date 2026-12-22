/** Client-safe instrument inference during workbook import. */

import {
  displayCfdBookSymbol,
  isBtcSymbol,
} from "@/lib/captain/bridge/treasury-shared";
import { isImportedBankIdTicker } from "@/lib/captain/core/identity-shared";
import type { AssetClass } from "@/lib/captain/core/types";
import { suggestCaptainTicker } from "@/lib/captain/import/import-symbol-resolve-shared";
import { lookupCoingeckoId } from "@/lib/captain/pricing/coingecko-ids-shared";
import {
  isEtoroAccountLabel,
  isEtoroCoinSymbol,
  isStoredEtoroCryptoType,
} from "@/lib/captain/pricing/crypto-pricing-route-shared";
import {
  defaultPricingTicker,
  isLogbookCashSymbol,
  normalizeInstrumentSymbol,
  parseOptionalIsin,
  parseOptionalWkn,
} from "@/lib/captain/pricing/instrument-shared";
import {
  classifyIdentifier,
  resolvePricingTickerSync,
} from "@/lib/captain/pricing/pricing-ticker-shared";
import {
  knownIsinForSymbol,
  knownIsinForWkn,
  knownPricingTickerForSymbol,
  knownPricingTickerForWkn,
  knownTickerForWkn,
  knownWknForSymbol,
} from "@/lib/captain/pricing/wkn-ticker-shared";
import { isXbtForkSymbol } from "@/lib/captain/pricing/xbt-live-shared";

/** Row shape for ISIN backfill (existing user_instruments). */
export type IsinBackfillCandidate = {
  symbol: string;
  wkn: string | null;
  isin: string | null;
  /** Upsert requires a pricing ticker — skip rows without one. */
  pricingTicker: string | null;
};

export type IsinBackfillPatch = {
  symbol: string;
  isin: string;
  /** Prefer existing WKN; fall back to symbol when symbol itself is the WKN. */
  wkn: string | null;
};

/**
 * Plan catalogued ISIN fills for instruments missing ISIN.
 * Never overwrites a non-empty ISIN; never invents ISINs outside the WKN catalog.
 */
export function planIsinBackfillFromKnownWkn(
  rows: ReadonlyArray<IsinBackfillCandidate>,
): IsinBackfillPatch[] {
  const patches: IsinBackfillPatch[] = [];
  for (const row of rows) {
    if (row.isin?.trim()) continue;
    if (!row.pricingTicker?.trim()) continue;
    const wkn = row.wkn?.trim() || null;
    const isin =
      knownIsinForWkn(wkn) ??
      knownIsinForWkn(row.symbol) ??
      knownIsinForSymbol(row.symbol);
    if (!isin) continue;
    patches.push({
      symbol: row.symbol,
      isin,
      wkn:
        wkn ??
        (knownIsinForWkn(row.symbol) ? row.symbol.trim() : null) ??
        knownWknForSymbol(row.symbol),
    });
  }
  return patches;
}

export type ImportInstrumentCandidate = {
  symbol: string;
  name?: string | null;
  exchange?: string | null;
  assetClass?: AssetClass;
  isin?: string | null;
  wkn?: string | null;
  /** Book the row landed on. An eToro label lets a coin ticker take an id. */
  accountName?: string | null;
  /** eToro CSV "Asset type" ("Crypto", "Stocks"). Not the buy/sell type. */
  etoroAssetType?: string | null;
};

export type ImportInstrumentSetup = {
  symbol: string;
  name: string | null;
  assetClass: AssetClass;
  pricingTicker: string;
  isin: string | null;
  wkn: string | null;
  coingeckoId: string | null;
};

const CRYPTO_EXCHANGES = new Set([
  "kraken",
  "binance",
  "coinbase",
  "bitstamp",
  "bitpanda",
  "kucoin",
  "bybit",
]);

export function mapImportAssetClass(
  raw?: string,
  symbol?: string,
  exchange?: string | null,
  accountType?: string | null,
): AssetClass {
  const v = (raw ?? "").toLowerCase();
  const book = normalizeInstrumentSymbol(symbol ?? "");
  const sym = normalizeInstrumentSymbol(displayCfdBookSymbol(book));
  if (isLogbookCashSymbol(sym) || accountType === "bank_cash") return "cash";
  if (
    v.includes("bitcoin") ||
    isBtcSymbol(book) ||
    isBtcSymbol(sym) ||
    isXbtForkSymbol(book) ||
    isXbtForkSymbol(sym)
  ) {
    return "bitcoin";
  }
  if (v.includes("crypto") && isBtcSymbol(sym)) return "bitcoin";
  if (v.includes("us")) return "us_equity";
  if (v.includes("eu")) return "eu_equity";
  if (v.includes("etf")) return "etf";
  if (v.includes("cash")) return "cash";

  const exchangeKey = (exchange ?? "").trim().toLowerCase();
  if (exchangeKey && CRYPTO_EXCHANGES.has(exchangeKey) && isBtcSymbol(sym)) {
    return "bitcoin";
  }

  if (parseOptionalWkn(sym) || parseOptionalIsin(sym)) return "eu_equity";
  if (sym.length <= 5 && /^[A-Z]+$/.test(sym)) return "us_equity";
  return "other";
}

function captainSymbolForImportCandidate(input: {
  symbol: string;
  isin?: string | null;
  wkn?: string | null;
  name?: string | null;
}): string {
  const raw = normalizeInstrumentSymbol(input.symbol);
  // Already a captain nickname — never replace QUAL with catalog QCOM.
  if (raw && !isImportedBankIdTicker(raw)) return raw;
  const suggested = suggestCaptainTicker({
    symbol: raw,
    isin: input.isin,
    wkn: input.wkn,
    name: input.name,
  });
  if (suggested && !isImportedBankIdTicker(suggested)) return suggested;
  return raw;
}

export type ImportInstrumentExistingRef = {
  symbol: string;
  isin?: string | null;
  wkn?: string | null;
};

/**
 * Join an import candidate onto an existing instrument by ISIN, then WKN,
 * then exact symbol. Prefers a captain nickname so QCOM does not land
 * beside QUAL when those IDs already exist.
 */
export function matchExistingImportInstrument<
  T extends ImportInstrumentExistingRef,
>(
  candidate: {
    symbol: string;
    isin?: string | null;
    wkn?: string | null;
  },
  existing: ReadonlyArray<T>,
): T | null {
  const symbol = normalizeInstrumentSymbol(candidate.symbol);
  const wkn =
    parseOptionalWkn(candidate.wkn) ??
    (classifyIdentifier(symbol) === "wkn" ? parseOptionalWkn(symbol) : null) ??
    knownWknForSymbol(symbol);
  const isin =
    parseOptionalIsin(candidate.isin) ??
    knownIsinForSymbol(symbol) ??
    knownIsinForWkn(wkn);

  const hits: T[] = [];
  const seen = new Set<string>();
  const push = (row: T) => {
    const key = normalizeInstrumentSymbol(row.symbol);
    if (!key || seen.has(key)) return;
    seen.add(key);
    hits.push(row);
  };

  if (isin) {
    for (const row of existing) {
      if (parseOptionalIsin(row.isin) === isin) push(row);
    }
  }
  if (wkn) {
    for (const row of existing) {
      if (parseOptionalWkn(row.wkn) === wkn) push(row);
    }
  }
  if (symbol) {
    for (const row of existing) {
      if (normalizeInstrumentSymbol(row.symbol) === symbol) push(row);
    }
  }

  const preferred = hits.find((row) => !isImportedBankIdTicker(row.symbol));
  return preferred ?? hits[0] ?? null;
}

export function buildImportInstrumentSetup(
  input: ImportInstrumentCandidate,
): ImportInstrumentSetup | null {
  const symbol = captainSymbolForImportCandidate(input);
  if (!symbol) return null;

  const symbolKind = classifyIdentifier(symbol);
  const wkn =
    parseOptionalWkn(input.wkn) ??
    (symbolKind === "wkn" ? symbol : null) ??
    knownWknForSymbol(symbol);
  // VB depot rows often ship WKN only — fill catalogued ISINs so identity is complete.
  const isin =
    parseOptionalIsin(input.isin) ??
    (symbolKind === "isin" ? symbol : null) ??
    knownIsinForWkn(wkn) ??
    knownIsinForSymbol(symbol);

  let assetClass =
    input.assetClass ??
    mapImportAssetClass(undefined, symbol, input.exchange ?? null);
  // WKN identity (or Symbol that is still a bank WKN/ISIN) implies a DE depot
  // book → Europe-listed default so EU Price listing aliases apply.
  // Do NOT force eu_equity merely because an ISIN field is present — US books
  // ship ISINs too (e.g. AAPL + US0378331005 must stay us_equity).
  const bankIdAsSymbol = symbolKind === "wkn" || symbolKind === "isin";
  if (
    (wkn || bankIdAsSymbol) &&
    (assetClass === "other" || assetClass === "us_equity")
  ) {
    assetClass = "eu_equity";
  }

  if (assetClass === "cash") return null;

  const pricingTicker = resolveImportPricingTicker({
    symbol,
    assetClass,
    wkn,
  });

  if (!pricingTicker && !isin && !wkn) return null;

  const coingeckoId =
    assetClass === "bitcoin"
      ? (lookupCoingeckoId(symbol) ?? null)
      : etoroImportCoingeckoId({
          symbol,
          isin,
          accountName: input.accountName,
          etoroAssetType: input.etoroAssetType,
        });

  return {
    symbol,
    name: input.name?.trim() || null,
    assetClass,
    pricingTicker,
    isin,
    wkn,
    coingeckoId,
  };
}

/**
 * Seed Price listing for import instruments.
 * Never leave WKN/ISIN as the live-feed code; prefer catalog + EU aliases.
 */
export function resolveImportPricingTicker(input: {
  symbol: string;
  assetClass: AssetClass;
  wkn?: string | null;
}): string {
  const symbol = normalizeInstrumentSymbol(displayCfdBookSymbol(input.symbol));
  const symbolKind = classifyIdentifier(symbol);
  const wkn =
    parseOptionalWkn(input.wkn) ?? (symbolKind === "wkn" ? symbol : null);

  // Explicit catalog Price listing wins (60D.F, OPC.HM, AMZ.F, …).
  const pinnedListing =
    knownPricingTickerForWkn(wkn) || knownPricingTickerForSymbol(symbol);
  if (pinnedListing) return pinnedListing;

  // Catalogued WKN → market Symbol, then resolve EU venue / aliases.
  const knownFromWkn = wkn ? knownTickerForWkn(wkn) : null;
  const listingSeed =
    knownFromWkn ||
    (symbolKind === "symbol" || symbolKind === "name" ? symbol : "") ||
    "";

  if (!listingSeed) return "";

  const resolved = resolvePricingTickerSync(listingSeed, input.assetClass);
  if (resolved) return resolved;

  return defaultPricingTicker(listingSeed, input.assetClass);
}

/**
 * Verified CoinGecko id for an eToro CSV coin that has no ISIN.
 * Asset class stays whatever the row already mapped to (usually us_equity).
 * A stock row (not crypto, not an eToro coin ticker, or an ISIN) stays null.
 */
function etoroImportCoingeckoId(input: {
  symbol: string;
  isin: string | null;
  accountName?: string | null;
  etoroAssetType?: string | null;
}): string | null {
  if (input.isin) return null;
  const cryptoType = isStoredEtoroCryptoType(input.etoroAssetType);
  const onEtoro =
    cryptoType ||
    isEtoroAccountLabel({
      accountName: input.accountName,
      institutionName: null,
    });
  if (!onEtoro) return null;
  if (!cryptoType && !isEtoroCoinSymbol(input.symbol)) return null;
  return lookupCoingeckoId(input.symbol) ?? null;
}

function preferEtoroAccountName(
  current: string | null | undefined,
  incoming: string | null | undefined,
): string | null {
  const next = incoming?.trim() || null;
  const prev = current?.trim() || null;
  if (
    next &&
    isEtoroAccountLabel({ accountName: next, institutionName: null })
  ) {
    return next;
  }
  if (
    prev &&
    isEtoroAccountLabel({ accountName: prev, institutionName: null })
  ) {
    return prev;
  }
  return next || prev;
}

function preferEtoroAssetType(
  current: string | null | undefined,
  incoming: string | null | undefined,
): string | null {
  if (isStoredEtoroCryptoType(incoming)) return incoming?.trim() || null;
  if (isStoredEtoroCryptoType(current)) return current?.trim() || null;
  return incoming?.trim() || current?.trim() || null;
}

function mergeIdentifier(
  current: string | null | undefined,
  incoming: string | null | undefined,
): string | null {
  return incoming?.trim() || current?.trim() || null;
}

function preferCaptainNickname(current: string, incoming: string): string {
  const left = normalizeInstrumentSymbol(current);
  const right = normalizeInstrumentSymbol(incoming);
  if (isImportedBankIdTicker(left) && !isImportedBankIdTicker(right)) {
    return right;
  }
  return left;
}

function importCandidateIdentityKey(row: {
  symbol: string;
  isin?: string | null;
  wkn?: string | null;
}): string {
  const symbol = normalizeInstrumentSymbol(row.symbol);
  const wkn =
    parseOptionalWkn(row.wkn) ??
    (classifyIdentifier(symbol) === "wkn" ? parseOptionalWkn(symbol) : null) ??
    knownWknForSymbol(symbol);
  const isin =
    parseOptionalIsin(row.isin) ??
    knownIsinForSymbol(symbol) ??
    knownIsinForWkn(wkn);
  if (isin) return `isin:${isin}`;
  if (wkn) return `wkn:${wkn}`;
  return `sym:${symbol}`;
}

/** Collapse QUAL + remapped QCOM (same ISIN/WKN) onto one candidate. */
export function mergeImportCandidatesByIdentity(
  candidates: readonly ImportInstrumentCandidate[],
): ImportInstrumentCandidate[] {
  const byKey = new Map<string, ImportInstrumentCandidate>();
  for (const row of candidates) {
    const key = importCandidateIdentityKey(row);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...row, symbol: normalizeInstrumentSymbol(row.symbol) });
      continue;
    }
    byKey.set(key, {
      symbol: preferCaptainNickname(existing.symbol, row.symbol),
      name: row.name?.trim() || existing.name || null,
      exchange: row.exchange?.trim() || existing.exchange || null,
      assetClass: existing.assetClass ?? row.assetClass,
      isin: mergeIdentifier(existing.isin, row.isin),
      wkn: mergeIdentifier(existing.wkn, row.wkn),
      accountName: preferEtoroAccountName(
        existing.accountName,
        row.accountName,
      ),
      etoroAssetType: preferEtoroAssetType(
        existing.etoroAssetType,
        row.etoroAssetType,
      ),
    });
  }
  return [...byKey.values()].sort((a, b) => {
    const left = isImportedBankIdTicker(a.symbol) ? 1 : 0;
    const right = isImportedBankIdTicker(b.symbol) ? 1 : 0;
    return left - right;
  });
}

export function collectImportInstrumentCandidates(input: {
  transactions: Array<{
    symbol: string;
    name?: string | null;
    exchange?: string | null;
    isin?: string | null;
    wkn?: string | null;
    accountName?: string | null;
    etoroAssetType?: string | null;
  }>;
  holdings: Array<{
    symbol: string;
    name?: string | null;
    assetClass: AssetClass;
    isin?: string | null;
    wkn?: string | null;
    accountName?: string | null;
    etoroAssetType?: string | null;
  }>;
}): ImportInstrumentCandidate[] {
  const bySymbol = new Map<string, ImportInstrumentCandidate>();

  for (const tx of input.transactions) {
    const symbol = captainSymbolForImportCandidate(tx);
    if (!symbol) continue;
    const existing = bySymbol.get(symbol);
    bySymbol.set(symbol, {
      symbol,
      name: tx.name?.trim() || existing?.name || null,
      exchange: tx.exchange?.trim() || existing?.exchange || null,
      assetClass: existing?.assetClass,
      isin: mergeIdentifier(existing?.isin, tx.isin),
      wkn: mergeIdentifier(existing?.wkn, tx.wkn),
      accountName: preferEtoroAccountName(
        existing?.accountName,
        tx.accountName,
      ),
      etoroAssetType: preferEtoroAssetType(
        existing?.etoroAssetType,
        tx.etoroAssetType,
      ),
    });
  }

  for (const holding of input.holdings) {
    const symbol = captainSymbolForImportCandidate(holding);
    if (!symbol) continue;
    const existing = bySymbol.get(symbol);
    bySymbol.set(symbol, {
      symbol,
      name: holding.name?.trim() || existing?.name || null,
      exchange: existing?.exchange ?? null,
      assetClass: holding.assetClass ?? existing?.assetClass,
      isin: mergeIdentifier(existing?.isin, holding.isin),
      wkn: mergeIdentifier(existing?.wkn, holding.wkn),
      accountName: preferEtoroAccountName(
        existing?.accountName,
        holding.accountName,
      ),
      etoroAssetType: preferEtoroAssetType(
        existing?.etoroAssetType,
        holding.etoroAssetType,
      ),
    });
  }

  return mergeImportCandidatesByIdentity([...bySymbol.values()]);
}
