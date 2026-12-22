/**
 * Pure parser for eToro Money crypto wallets (`accountType: Crypto`).
 * Westara shell is `btc_exchange` — never Giro / Istwerte.
 * Quantity is native coin units, never *InFiat.
 */

import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/instrument-identity-shared";

export type EtoroCryptoWallet = {
  vendorAccountId: string;
  symbol: string;
  quantity: number;
  /** Fiat mark for ledger amount when the vendor sent *InFiat. */
  fiatValue: number | null;
  fiatCurrency: string | null;
  amountConfirmed: boolean;
};

const FIAT_OR_CASH = new Set([
  "EUR",
  "USD",
  "GBP",
  "CHF",
  "CAD",
  "AUD",
  "JPY",
  "DKK",
  "SEK",
  "NOK",
  "PLN",
  "CASH",
]);

/** Common eToro Money crypto tickers. Unknown coins are dropped. */
const CRYPTO_TICKERS = new Set([
  "BTC",
  "XBT",
  "ETH",
  "SOL",
  "XRP",
  "ADA",
  "DOGE",
  "LTC",
  "BCH",
  "AVAX",
  "DOT",
  "LINK",
  "UNI",
  "ATOM",
  "XLM",
  "NEAR",
  "TON",
  "TRX",
  "SHIB",
  "MATIC",
  "POL",
  "SUI",
  "APT",
  "FIL",
  "AAVE",
  "MKR",
  "BNB",
  "ETC",
  "XMR",
  "ZEC",
]);

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function isEtoroCryptoAccountType(
  raw: string | null | undefined,
): boolean {
  return raw?.trim().toLowerCase() === "crypto";
}

export function etoroCryptoBookSymbol(
  raw: string | null | undefined,
): string | null {
  const symbol = (raw ?? "").trim().toUpperCase();
  if (!symbol || FIAT_OR_CASH.has(symbol) || isLogbookCashSymbol(symbol)) {
    return null;
  }
  if (isBtcSymbol(symbol)) return "BTC";
  if (!CRYPTO_TICKERS.has(symbol)) return null;
  return symbol;
}

export function etoroCryptoVendorAccountId(
  accountId: unknown,
  symbol: string,
): string {
  const tick = symbol.trim().toUpperCase();
  if (typeof accountId === "number" && Number.isFinite(accountId)) {
    return `crypto:${Math.trunc(accountId)}`;
  }
  if (typeof accountId === "string" && accountId.trim()) {
    const id = accountId.trim();
    return id.toLowerCase().startsWith("crypto:") ? id : `crypto:${id}`;
  }
  return `crypto:${tick}`;
}

export function etoroCryptoDisplayName(symbol: string): string {
  return `eToro · ${symbol.trim().toUpperCase()}`;
}

function cryptoRowsFromPayload(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  const root = asRecord(payload);
  if (!root) return [];
  if (Array.isArray(root.balances)) return root.balances;
  if (Array.isArray(root.items)) return root.items;
  if (Array.isArray(root.accounts)) return root.accounts;
  if (
    root.accountId != null ||
    root.id != null ||
    (typeof root.currency === "string" &&
      (root.accountType != null || root.equityDetails != null))
  ) {
    return [root];
  }
  return [];
}

function nativeCryptoQuantity(row: Record<string, unknown>): number | null {
  const details = asRecord(row.equityDetails);
  const n = Number(details?.spendableBalance);
  return Number.isFinite(n) ? n : null;
}

function cryptoFiatMark(row: Record<string, unknown>): {
  fiatValue: number | null;
  fiatCurrency: string | null;
} {
  const details = asRecord(row.equityDetails);
  const fiatRaw = details?.spendableBalanceInFiat;
  const n = Number(fiatRaw);
  const ccy = String(details?.fiatConversionCurrency ?? "")
    .trim()
    .toUpperCase();
  return {
    fiatValue: Number.isFinite(n) ? n : null,
    fiatCurrency: ccy.length === 3 ? ccy : null,
  };
}

function tickerFromRow(row: Record<string, unknown>): string | null {
  const fromCcy = etoroCryptoBookSymbol(
    typeof row.currency === "string" ? row.currency : null,
  );
  if (fromCcy) return fromCcy;
  const details = asRecord(row.equityDetails);
  const fromDetails = etoroCryptoBookSymbol(
    typeof details?.cryptoSymbol === "string"
      ? details.cryptoSymbol
      : typeof details?.symbol === "string"
        ? details.symbol
        : null,
  );
  return fromDetails;
}

/**
 * Parse `GET /api/v1/balances/crypto?expand=equityDetails`.
 * `assumeCrypto` keeps by-type rows when accountType is omitted.
 */
export function parseEtoroCryptoWallets(
  payload: unknown,
  options?: { assumeCrypto?: boolean },
): EtoroCryptoWallet[] {
  const out: EtoroCryptoWallet[] = [];
  const seen = new Set<string>();
  for (const item of cryptoRowsFromPayload(payload)) {
    const row = asRecord(item);
    if (!row) continue;
    const typeRaw = String(row.accountType ?? row.account_type ?? "").trim();
    if (typeRaw) {
      if (!isEtoroCryptoAccountType(typeRaw)) continue;
    } else if (!options?.assumeCrypto) {
      continue;
    }
    const symbol = tickerFromRow(row);
    if (!symbol) continue;
    const quantity = nativeCryptoQuantity(row);
    if (quantity == null) continue;
    const vendorAccountId = etoroCryptoVendorAccountId(
      row.accountId ?? row.id,
      symbol,
    );
    if (seen.has(vendorAccountId)) continue;
    seen.add(vendorAccountId);
    const fiat = cryptoFiatMark(row);
    out.push({
      vendorAccountId,
      symbol,
      quantity,
      fiatValue: fiat.fiatValue,
      fiatCurrency: fiat.fiatCurrency,
      amountConfirmed: true,
    });
  }
  return out;
}

export function shouldCreateEtoroCryptoShell(quantity: number): boolean {
  return Number.isFinite(quantity) && quantity !== 0;
}

export type EtoroCryptoShellCandidate = {
  id: string;
  name: string;
  accountType: string | null;
  institutionName: string | null;
};

/** Leftover is unmapped only — seed `takenIds` with every child map for the user. */
export function pickLeftoverEtoroCryptoShell(input: {
  symbol: string;
  shells: readonly EtoroCryptoShellCandidate[];
  takenIds: ReadonlySet<string>;
}): string | null {
  const expected = etoroCryptoDisplayName(input.symbol);
  const hits = input.shells.filter((shell) => {
    if (input.takenIds.has(shell.id)) return false;
    if (shell.accountType !== "btc_exchange") return false;
    const inst = (shell.institutionName ?? "").trim().toLowerCase();
    const name = shell.name.trim();
    const looksEtoro = inst === "etoro" || name.startsWith("eToro ·");
    return (
      looksEtoro && (name === expected || name.startsWith(`${expected} ·`))
    );
  });
  if (hits.length === 1) return hits[0].id;
  return null;
}
