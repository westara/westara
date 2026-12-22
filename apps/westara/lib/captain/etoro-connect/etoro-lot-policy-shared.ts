/**
 * One skip + book-ticker policy for eToro CSV and native connect.
 * Suffix `.CFD` only for crypto CFDs and GOLD/OIL/FX/index — equity tickers stay.
 */

import { cfdBookTicker } from "@/lib/captain/bridge/treasury-shared";
import { suggestCaptainTicker } from "@/lib/captain/import/import-symbol-resolve-shared";
import type { EtoroSkipReason } from "@/lib/captain/import/parsers/etoro-identity-shared";
import { parseOptionalIsin } from "@/lib/captain/pricing/instrument-shared";

export type EtoroLotFields = {
  positionId?: number | string | null;
  symbol?: string | null;
  name?: string | null;
  isin?: string | null;
  leverage?: number | null;
  settlementType?: string | null;
  direction?: string | null;
  socialTradeId?: number | null;
  assetType?: string | null;
};

const CRYPTO_TICKERS = new Set([
  "BTC",
  "XBT",
  "ETH",
  "XRP",
  "SOL",
  "ADA",
  "DOGE",
  "LTC",
  "BCH",
  "AVAX",
]);

const BITCOIN_CASHISH_CORES = new Set(["BCH", "BSV", "BTG"]);

function isEtoroEquityAssetType(assetType: string | null | undefined): boolean {
  const a = (assetType ?? "").toLowerCase();
  if (!a) return false;
  return (
    a.includes("stock") ||
    a.includes("etf") ||
    a.includes("fund") ||
    a.includes("equity")
  );
}

function looksLikeEquityProductName(name?: string | null): boolean {
  const v = (name ?? "").toUpperCase();
  if (!v) return false;
  return /\b(ETF|ETFS|UCITS|ISHARES|VANGUARD|SPDR|INVESCO|WISDOMTREE|INC\.?|CORP|LTD|PLC|SE|NV|AG|TRUST)\b/.test(
    v,
  );
}

/** GOLD / OIL / EURUSD when the catalog left assetType empty. */
export function looksLikeCfdTicker(
  symbol?: string | null,
  name?: string | null,
): boolean {
  const symbolKey = (symbol ?? "").replace(/\s+/g, "").toUpperCase();
  if (/^[A-Z]{3}\/?[A-Z]{3}$/.test(symbolKey)) return true;
  const v = `${symbol ?? ""} ${name ?? ""}`.trim().toUpperCase();
  if (!v) return false;
  return (
    /\b(GOLD|SILVER|OIL|BRENT|SPX500|NSDQ100|DJ30|DAX|FTSE|CAC40|EURUSD|GBPUSD|USDJPY)\b/.test(
      v,
    ) && !/\b(ETF|INC|CORP|SE|NV|LTD|PLC)\b/.test(v)
  );
}

function etoroSymbolCore(symbol: string | null | undefined): string {
  return (symbol ?? "").trim().toUpperCase().split(".")[0]?.split("-")[0] ?? "";
}

function isEtoroBitcoinCashishName(name: string): boolean {
  return /\bbitcoin cash\b|\bbch\b|\bbsv\b|\bbtg\b/.test(name);
}

function isEtoroTightBitcoinName(name: string): boolean {
  return /^(bitcoin|btc|xbt)(\s+cfd)?$/.test(name);
}

export function isEtoroCryptoInstrument(input: {
  symbol?: string | null;
  name?: string | null;
  assetType?: string | null;
}): boolean {
  if (isEtoroEquityAssetType(input.assetType)) return false;
  const asset = (input.assetType ?? "").toLowerCase();
  if (asset.includes("crypto")) return true;
  const symbol = (input.symbol ?? "").trim().toUpperCase();
  const core = etoroSymbolCore(symbol);
  if (CRYPTO_TICKERS.has(symbol) || CRYPTO_TICKERS.has(core)) return true;
  const name = (input.name ?? "").toLowerCase().trim();
  return (
    Boolean(name) &&
    (isEtoroTightBitcoinName(name) || /^(ethereum|eth)(\s+cfd)?$/.test(name))
  );
}

export function isEtoroBitcoinInstrument(input: {
  symbol?: string | null;
  name?: string | null;
  assetType?: string | null;
}): boolean {
  if (isEtoroEquityAssetType(input.assetType)) return false;
  const core = etoroSymbolCore(input.symbol);
  if (BITCOIN_CASHISH_CORES.has(core)) return false;
  if (core === "BTC" || core === "XBT" || core === "BITCOIN") return true;
  const asset = (input.assetType ?? "").toLowerCase();
  if (!asset.includes("crypto")) return false;
  const name = (input.name ?? "").toLowerCase().trim();
  if (!name || isEtoroBitcoinCashishName(name)) return false;
  return isEtoroTightBitcoinName(name);
}

function isCfdSettlement(lot: { settlementType?: string | null }): boolean {
  return (lot.settlementType ?? "").toLowerCase() === "cfd";
}

/**
 * Suffix only crypto CFDs and GOLD/OIL/FX/index.
 * Equities (including CFD-settled stocks/ETFs) keep the catalog ticker.
 */
export function shouldBookCfdSuffix(lot: {
  settlementType?: string | null;
  symbol?: string | null;
  name?: string | null;
  assetType?: string | null;
}): boolean {
  if (
    isEtoroEquityAssetType(lot.assetType) ||
    looksLikeEquityProductName(lot.name)
  ) {
    return false;
  }
  if (isEtoroCryptoInstrument(lot)) return isCfdSettlement(lot);
  return looksLikeCfdTicker(lot.symbol, lot.name);
}

export function isEtoroCopyLot(lot: EtoroLotFields): boolean {
  return lot.socialTradeId != null && Number(lot.socialTradeId) > 0;
}

export function classifyEtoroLot(
  lot: EtoroLotFields,
  options?: { copyBook?: boolean },
): EtoroSkipReason | null {
  const copy = isEtoroCopyLot(lot);
  if (copy && !options?.copyBook) return "copy";
  const direction = (lot.direction ?? "long").toLowerCase();
  if (direction === "short") return "cfd";
  const lev = Number(lot.leverage ?? 1);
  if (!options?.copyBook && Number.isFinite(lev) && lev > 1 + 1e-9) {
    return "leverage";
  }
  const settlement = (lot.settlementType ?? "").toLowerCase();
  if (
    settlement === "trs" ||
    settlement === "cmt" ||
    settlement === "realfutures"
  ) {
    return "cfd";
  }
  if (isEtoroCryptoInstrument(lot)) {
    const realCrypto = settlement === "real" || settlement === "margintrade";
    if (!realCrypto && settlement !== "cfd") return "cfd";
  }
  const isin = parseOptionalIsin(lot.isin ?? "") ?? "";
  const suggested = suggestCaptainTicker({
    symbol: lot.symbol,
    isin,
    name: lot.name,
  });
  if (!isin && !suggested) return "unmapped";
  return null;
}

export function resolveEtoroTradeSymbol(input: {
  symbol?: string | null;
  name?: string | null;
  isin?: string | null;
  settlementType?: string | null;
  assetType?: string | null;
}): { symbol: string; name: string; isin?: string } | null {
  const isin = parseOptionalIsin(input.isin ?? "") ?? "";
  const suggested = suggestCaptainTicker({
    symbol: input.symbol,
    isin,
    name: input.name,
  });
  const symbol = suggested || isin;
  if (!symbol) return null;
  const name = (input.name || input.symbol || symbol).trim();
  if (!shouldBookCfdSuffix(input)) {
    return { symbol, name, isin: isin || undefined };
  }
  const cfdName = /cfd/i.test(name) ? name : `${name} CFD`;
  const core = isEtoroBitcoinInstrument(input) ? "BTC" : symbol;
  return {
    symbol: cfdBookTicker(core),
    name: cfdName,
    isin: isin || undefined,
  };
}
