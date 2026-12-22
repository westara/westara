/** Client-safe ticker resolution from security names during import. */

import { isImportedBankIdTicker } from "@/lib/captain/core/identity-shared";
import {
  normalizeInstrumentSymbol,
  parseOptionalIsin,
  parseOptionalWkn,
} from "@/lib/captain/pricing/instrument-shared";
import {
  classifyIdentifier,
  normalizeTickerInput,
} from "@/lib/captain/pricing/pricing-ticker-shared";
import {
  knownIsinForSymbol,
  knownTickerForIsin,
  knownTickerForWkn,
  knownWknForSymbol,
} from "@/lib/captain/pricing/wkn-ticker-shared";

export type HoldingSymbolRef = {
  symbol: string;
  name?: string | null;
  accountName: string;
  isin?: string | null;
  wkn?: string | null;
};

export type SymbolResolveSource =
  | "column"
  | "ticker_like_label"
  | "holdings_account"
  | "holdings"
  | "alias"
  | "fuzzy_holdings"
  | "holdings_isin"
  | "holdings_wkn"
  /** Well-known German WKN catalog (import remap / heal). */
  | "wkn_catalog";

export type SymbolResolveSuccess = {
  ok: true;
  symbol: string;
  source: SymbolResolveSource;
  /** Original security label when ticker was inferred (not from Symbol column). */
  inferredFrom?: string;
  suggested: boolean;
};

export type SymbolResolveFailure = {
  ok: false;
  label?: string;
  candidates: string[];
};

export type SymbolResolveResult = SymbolResolveSuccess | SymbolResolveFailure;

const TICKER_PATTERN = /^[A-Z0-9][A-Z0-9.-]{0,11}$/;

/** Well-known security names → tickers when Holdings tab has no match. */
const NAME_ALIASES: Record<string, string> = {
  apple: "AAPL",
  "apple inc": "AAPL",
  bitcoin: "BTC",
  btc: "BTC",
  coinbase: "COIN",
  ethereum: "ETH",
  eth: "ETH",
  marathon: "MARA",
  "marathon digital": "MARA",
  microstrategy: "MSTR",
  microsoft: "MSFT",
  nvidia: "NVDA",
  riot: "RIOT",
  "riot platforms": "RIOT",
  sap: "SAP",
  "sap se": "SAP",
  tesla: "TSLA",
};

export function looksLikeTicker(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 12) return false;
  if (/\s/.test(trimmed)) return false;

  const upper = trimmed.toUpperCase();
  if (!TICKER_PATTERN.test(upper)) return false;

  // "Bitcoin", "Apple" — prose names, not tickers
  if (trimmed !== upper && trimmed.length > 5) return false;

  // Short lowercase tokens (btc, eth, aapl) are still tickers
  if (/[a-z]/.test(trimmed) && trimmed.length > 5) return false;

  return true;
}

/**
 * Captain nickname for AIS/CSV persist — never ISIN; never a catalogued WKN.
 * Last-resort unknown WKN stays provisional so a first-time uncatalogued
 * depot line can still land (instrument map / orphan cleanup can upgrade).
 */
export function suggestCaptainTicker(input: {
  symbol?: string | null;
  isin?: string | null;
  wkn?: string | null;
  name?: string | null;
}): string | null {
  const wkn = parseOptionalWkn(input.wkn);
  const isin = parseOptionalIsin(input.isin);
  const explicit = input.symbol?.trim() ?? "";
  const explicitKind = explicit ? classifyIdentifier(explicit) : "empty";

  const fromWkn = wkn ? knownTickerForWkn(wkn) : null;
  if (fromWkn) return normalizeInstrumentSymbol(fromWkn);

  const fromIsin = isin ? knownTickerForIsin(isin) : null;
  if (fromIsin) return normalizeInstrumentSymbol(fromIsin);

  if (explicitKind === "wkn") {
    const catalog = knownTickerForWkn(explicit);
    if (catalog) return normalizeInstrumentSymbol(catalog);
  }
  if (explicitKind === "isin") {
    const catalog = knownTickerForIsin(explicit);
    if (catalog) return normalizeInstrumentSymbol(catalog);
  }

  if (
    explicit &&
    looksLikeTicker(explicit) &&
    !isImportedBankIdTicker(explicit)
  ) {
    return normalizeInstrumentSymbol(explicit);
  }

  const name = input.name?.trim() ?? "";
  if (name && looksLikeTicker(name) && !isImportedBankIdTicker(name)) {
    return normalizeInstrumentSymbol(name);
  }

  if (wkn) return wkn;
  if (explicitKind === "wkn") {
    const parsed = parseOptionalWkn(explicit);
    if (parsed) return parsed;
  }
  return null;
}

export function normalizeSecurityNameKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .replace(/[.,'"()]/g, "")
    .replace(
      /\s+(inc|corp|corporation|ltd|limited|se|ag|sa|plc|co|holdings)\.?$/i,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();
}

function sourceLabel(source: SymbolResolveSource): string {
  switch (source) {
    case "column":
      return "Symbol column";
    case "ticker_like_label":
      return "ticker-shaped name";
    case "holdings_account":
    case "holdings":
      return "Holdings tab";
    case "alias":
      return "known name map";
    case "fuzzy_holdings":
      return "Holdings tab (fuzzy match)";
    case "holdings_isin":
      return "Holdings tab (ISIN)";
    case "holdings_wkn":
      return "Holdings tab (WKN)";
    case "wkn_catalog":
      return "known WKN catalog";
  }
}

export function formatSymbolInferenceWarning(
  tab: string,
  row: number,
  symbol: string,
  inferredFrom: string,
  source: SymbolResolveSource,
): string {
  return `${tab} row ${row}: Symbol “${symbol}” inferred from “${inferredFrom}” (${sourceLabel(source)})`;
}

function preferIndexedNickname(
  current: string | undefined,
  next: string,
): string {
  if (!current) return next;
  if (isImportedBankIdTicker(current) && !isImportedBankIdTicker(next)) {
    return next;
  }
  return current;
}

function buildHoldingsIndexes(holdings: HoldingSymbolRef[]) {
  const byAccountName = new Map<string, Map<string, string>>();
  const globalByName = new Map<string, Set<string>>();
  const byIsin = new Map<string, string>();
  const byWkn = new Map<string, string>();

  for (const h of holdings) {
    const sym = h.symbol.toUpperCase();
    const isin = parseOptionalIsin(h.isin) ?? knownIsinForSymbol(sym);
    const wkn = parseOptionalWkn(h.wkn) ?? knownWknForSymbol(sym);
    if (isin) byIsin.set(isin, preferIndexedNickname(byIsin.get(isin), sym));
    if (wkn) byWkn.set(wkn, preferIndexedNickname(byWkn.get(wkn), sym));

    const key = normalizeSecurityNameKey(h.name ?? "");
    if (!key) continue;

    if (!globalByName.has(key)) globalByName.set(key, new Set());
    globalByName.get(key)?.add(sym);

    if (!byAccountName.has(h.accountName)) {
      byAccountName.set(h.accountName, new Map());
    }
    byAccountName.get(h.accountName)?.set(key, sym);
  }

  return { byAccountName, globalByName, byIsin, byWkn };
}

function uniqueSymbols(symbols: Iterable<string>): string[] {
  return [...new Set([...symbols].map((s) => s.toUpperCase()))];
}

function lookupHoldings(
  label: string,
  accountName: string | undefined,
  indexes: ReturnType<typeof buildHoldingsIndexes>,
): SymbolResolveSuccess | null {
  const key = normalizeSecurityNameKey(label);
  if (!key) return null;

  if (accountName) {
    const accountMap = indexes.byAccountName.get(accountName);
    const accountSymbol = accountMap?.get(key);
    if (accountSymbol) {
      return {
        ok: true,
        symbol: accountSymbol,
        source: "holdings_account",
        inferredFrom: label,
        suggested: true,
      };
    }
  }

  const globalMatches = indexes.globalByName.get(key);
  if (globalMatches?.size === 1) {
    return {
      ok: true,
      symbol: [...globalMatches][0],
      source: "holdings",
      inferredFrom: label,
      suggested: true,
    };
  }

  return null;
}

function fuzzyHoldingsMatch(
  label: string,
  accountName: string | undefined,
  holdings: HoldingSymbolRef[],
): SymbolResolveSuccess | null {
  const key = normalizeSecurityNameKey(label);
  if (!key || key.length < 4) return null;

  const scoped = accountName
    ? holdings.filter((h) => h.accountName === accountName)
    : holdings;

  const matches = scoped.filter((h) => {
    const hKey = normalizeSecurityNameKey(h.name ?? "");
    if (!hKey) return false;
    return hKey.includes(key) || key.includes(hKey);
  });

  const symbols = uniqueSymbols(matches.map((m) => m.symbol));
  if (symbols.length !== 1) return null;

  return {
    ok: true,
    symbol: symbols[0],
    source: "fuzzy_holdings",
    inferredFrom: label,
    suggested: true,
  };
}

function collectCandidates(
  label: string,
  holdings: HoldingSymbolRef[],
): string[] {
  const key = normalizeSecurityNameKey(label);
  if (!key) return [];

  const indexes = buildHoldingsIndexes(holdings);
  const fromName = indexes.globalByName.get(key);
  if (fromName?.size) return uniqueSymbols(fromName);

  const fuzzy = holdings
    .filter((h) => {
      const hKey = normalizeSecurityNameKey(h.name ?? "");
      return hKey && (hKey.includes(key) || key.includes(hKey));
    })
    .map((h) => h.symbol);
  return uniqueSymbols(fuzzy).slice(0, 5);
}

/**
 * Resolves a transaction ticker from Symbol/Ticker and/or Name columns.
 * When only a security name is present, matches Holdings tab names and known aliases.
 */
function lookupIdentifier(
  value: string,
  indexes: ReturnType<typeof buildHoldingsIndexes>,
  kind: "isin" | "wkn",
): SymbolResolveSuccess | null {
  const normalized = normalizeTickerInput(value);
  const parsed =
    kind === "isin"
      ? parseOptionalIsin(normalized)
      : parseOptionalWkn(normalized);
  if (!parsed) return null;

  const symbol =
    kind === "isin" ? indexes.byIsin.get(parsed) : indexes.byWkn.get(parsed);
  if (!symbol) return null;

  return {
    ok: true,
    symbol,
    source: kind === "isin" ? "holdings_isin" : "holdings_wkn",
    inferredFrom: parsed,
    suggested: true,
  };
}

/** Re-resolve a parsed transaction symbol against merged workbook + DB holdings. */
export function remapParsedTransactionSymbol(
  tx: {
    symbol: string;
    name?: string;
    isin?: string;
    wkn?: string;
    accountName: string;
  },
  holdings: HoldingSymbolRef[],
): {
  symbol: string;
  symbolInferredFrom?: string;
  remapped: boolean;
} {
  const resolved = resolveTransactionSymbol({
    symbolRaw: tx.symbol,
    nameRaw: tx.name,
    isinRaw: tx.isin,
    wknRaw: tx.wkn,
    accountName: tx.accountName,
    holdings,
  });

  // Holdings / name resolution first; then catalog for residual bank WKNs.
  // Parse path intentionally does NOT use the catalog so bank Symbol stays
  // visible on the instrument map (bankSymbol / provisional_id).
  if (resolved.ok) {
    const stillBankId =
      classifyIdentifier(resolved.symbol) === "wkn" ||
      classifyIdentifier(resolved.symbol) === "isin";
    if (stillBankId) {
      const catalog = catalogTickerFromTx(tx);
      if (catalog) {
        return {
          symbol: catalog,
          symbolInferredFrom: resolved.inferredFrom ?? tx.wkn ?? tx.symbol,
          remapped: true,
        };
      }
    }
    const remapped = resolved.symbol !== tx.symbol.trim().toUpperCase();
    return {
      symbol: resolved.symbol,
      symbolInferredFrom:
        remapped && resolved.inferredFrom ? resolved.inferredFrom : undefined,
      remapped,
    };
  }

  const catalog = catalogTickerFromTx(tx);
  if (catalog) {
    return {
      symbol: catalog,
      symbolInferredFrom: tx.wkn ?? tx.symbol,
      remapped: true,
    };
  }

  return { symbol: tx.symbol, remapped: false };
}

function catalogTickerFromTx(tx: {
  symbol: string;
  wkn?: string;
  isin?: string;
}): string | null {
  if (tx.wkn?.trim()) {
    const fromField = knownTickerForWkn(tx.wkn);
    if (fromField) return fromField;
  }
  const isin = parseOptionalIsin(tx.isin);
  if (isin) {
    const fromIsin = knownTickerForIsin(isin);
    if (fromIsin) return fromIsin;
  }
  const kind = classifyIdentifier(tx.symbol);
  if (kind === "wkn") return knownTickerForWkn(tx.symbol);
  if (kind === "isin") return knownTickerForIsin(tx.symbol);
  return null;
}

export function resolveTransactionSymbol(input: {
  symbolRaw?: string;
  nameRaw?: string;
  isinRaw?: string;
  wknRaw?: string;
  accountName?: string;
  holdings?: HoldingSymbolRef[];
}): SymbolResolveResult {
  const holdings = input.holdings ?? [];
  const indexes = buildHoldingsIndexes(holdings);

  let symbolRaw = input.symbolRaw?.trim() ?? "";
  let nameRaw = input.nameRaw?.trim() ?? "";
  const isinRaw = input.isinRaw?.trim() ?? "";
  const wknRaw = input.wknRaw?.trim() ?? "";

  if (isinRaw) {
    const hit = lookupIdentifier(isinRaw, indexes, "isin");
    if (hit) return hit;
  }

  if (wknRaw) {
    const hit = lookupIdentifier(wknRaw, indexes, "wkn");
    if (hit) return hit;
  }

  if (symbolRaw) {
    const symbolKind = classifyIdentifier(symbolRaw);
    if (symbolKind === "isin") {
      const hit = lookupIdentifier(symbolRaw, indexes, "isin");
      if (hit) return hit;
    }
    if (symbolKind === "wkn") {
      const hit = lookupIdentifier(symbolRaw, indexes, "wkn");
      if (hit) return hit;
    }
  }

  if (symbolRaw && !looksLikeTicker(symbolRaw) && !nameRaw) {
    nameRaw = symbolRaw;
    symbolRaw = "";
  }

  if (symbolRaw && looksLikeTicker(symbolRaw)) {
    return {
      ok: true,
      symbol: symbolRaw.toUpperCase(),
      source: "column",
      suggested: false,
    };
  }

  const label = nameRaw || symbolRaw;
  if (!label) {
    return { ok: false, candidates: [] };
  }

  if (looksLikeTicker(label)) {
    return {
      ok: true,
      symbol: label.toUpperCase(),
      source: "ticker_like_label",
      inferredFrom: label,
      suggested: true,
    };
  }

  const holdingsHit = lookupHoldings(label, input.accountName, indexes);
  if (holdingsHit) return holdingsHit;

  const aliasKey = normalizeSecurityNameKey(label);
  const aliasSymbol = NAME_ALIASES[aliasKey];
  if (aliasSymbol) {
    return {
      ok: true,
      symbol: aliasSymbol,
      source: "alias",
      inferredFrom: label,
      suggested: true,
    };
  }

  const fuzzy = fuzzyHoldingsMatch(label, input.accountName, holdings);
  if (fuzzy) return fuzzy;

  return {
    ok: false,
    label,
    candidates: collectCandidates(label, holdings),
  };
}
