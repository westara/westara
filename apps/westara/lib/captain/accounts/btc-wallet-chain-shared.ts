/**
 * Which chain a `btc_wallet` zpub watches.
 * Stored on `accounts.network`. A blank legacy wallet is SHA-256 Bitcoin.
 * The BLAKE2b coin is Bitcoin XBT, booked as BTCB2. Bare ticker XBT stays Bitcoin.
 */

export const BTC_WALLET_CHAINS = ["bitcoin", "xbt"] as const;
export type BtcWalletChain = (typeof BTC_WALLET_CHAINS)[number];

/** Public Esplora for the BLAKE2b chain. Ops may override with `XBT_ESPLORA_URL`. */
export const XBT_PLATFORM_ESPLORA_DEFAULT = "https://xbt.westara.io/api";

export function parseBtcWalletChain(
  raw: string | null | undefined,
): BtcWalletChain | null {
  const value = raw?.trim().toLowerCase() ?? "";
  if (value === "bitcoin" || value === "xbt") return value;
  return null;
}

/** Existing wallets with no chain keep the SHA-256 indexer and the BTC symbol. */
export function btcWalletChainOrBitcoin(
  raw: string | null | undefined,
): BtcWalletChain {
  return parseBtcWalletChain(raw) ?? "bitcoin";
}

export function btcWalletBookSymbol(chain: BtcWalletChain): "BTC" | "BTCB2" {
  return chain === "xbt" ? "BTCB2" : "BTC";
}

/**
 * Book ticker for a `btc_wallet` row. BLAKE2b (`xbt`) is BTCB2.
 * Blank or SHA-256 stays BTC. Other account types return null.
 */
export function btcWalletLedgerSymbol(
  accountType: string | null | undefined,
  network: string | null | undefined,
): "BTC" | "BTCB2" | null {
  if (accountType !== "btc_wallet") return null;
  return btcWalletBookSymbol(btcWalletChainOrBitcoin(network));
}

export function btcWalletLedgerPrefix(chain: BtcWalletChain): "btc" | "xbt" {
  return chain === "xbt" ? "xbt" : "btc";
}

/**
 * Bars on the Bitcoin disc for an account row.
 * A wallet follows `accounts.network`. An exchange stays SHA-256.
 * Other types have no coin mark.
 */
export function bitcoinMarkLinesForAccount(
  accountType: string | null | undefined,
  network: string | null | undefined,
): 1 | 2 | null {
  if (accountType === "btc_exchange") return 1;
  if (accountType !== "btc_wallet") return null;
  return btcWalletChainOrBitcoin(network) === "xbt" ? 2 : 1;
}
