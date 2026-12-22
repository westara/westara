import { btcWalletLedgerSymbol } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import {
  assetClassLabel,
  BITCOIN_ASSET_CLASS,
  resolveDefaultAssetClassForSymbol,
  SELECTABLE_ASSET_CLASS_OPTIONS,
} from "@/lib/captain/core/asset-class-shared";
import type { AssetClass } from "@/lib/captain/core/types";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/cash-symbol-shared";
import { isXbtForkSymbol } from "@/lib/captain/pricing/xbt-live-shared";

export type PriceFeedStatus =
  | "live"
  | "delayed"
  | "stale"
  | "unresolved"
  | "na";

export type UserInstrumentRow = {
  symbol: string;
  name: string | null;
  assetClass: AssetClass;
  pricingTicker: string;
  isin: string | null;
  wkn: string | null;
  coingeckoId: string | null;
  /** Absent on older callers. Market when omitted. */
  quoteMode?: "market" | "statement";
  quoteVerifiedAt: string | null;
  priceFeedStatus: PriceFeedStatus;
};

export {
  isLogbookCashSymbol,
  LOGBOOK_CASH_SYMBOLS,
} from "@/lib/captain/pricing/cash-symbol-shared";

const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
const WKN_RE = /^[A-Z0-9]{6}$/;

export function normalizeIsin(value: string | null | undefined): string | null {
  const normalized = value?.trim().toUpperCase() ?? "";
  if (!normalized) return null;
  return ISIN_RE.test(normalized) ? normalized : null;
}

export function normalizeWkn(value: string | null | undefined): string | null {
  const normalized = value?.trim().toUpperCase() ?? "";
  if (!normalized) return null;
  return WKN_RE.test(normalized) ? normalized : null;
}

export function parseOptionalIsin(
  value: string | null | undefined,
): string | null {
  const normalized = value?.trim().toUpperCase() ?? "";
  if (!normalized) return null;
  return normalizeIsin(normalized);
}

export function parseOptionalWkn(
  value: string | null | undefined,
): string | null {
  const normalized = value?.trim().toUpperCase() ?? "";
  if (!normalized) return null;
  return normalizeWkn(normalized);
}

export const INSTRUMENT_ASSET_CLASS_OPTIONS = SELECTABLE_ASSET_CLASS_OPTIONS;

export { assetClassLabel };

export function normalizeInstrumentSymbol(symbol: string): string {
  return symbol.trim().toUpperCase();
}

export function normalizePricingTicker(ticker: string): string {
  return ticker.trim().toUpperCase();
}

export function defaultAssetClassForAccountType(
  accountType: string | null | undefined,
): AssetClass {
  return resolveDefaultAssetClassForSymbol("", accountType);
}

export function defaultSymbolForAccountType(
  accountType: string | null | undefined,
  baseCurrency = "EUR",
  network?: string | null,
): string {
  if (
    accountType === "bank_cash" ||
    accountType === "credit_card" ||
    accountType === "membership"
  ) {
    return baseCurrency.trim().toUpperCase() || "EUR";
  }
  const wallet = btcWalletLedgerSymbol(accountType, network);
  if (wallet) return wallet;
  if (
    accountType === "btc_exchange" ||
    accountType === "crypto_exchange" ||
    accountType === "crypto_wallet"
  ) {
    return "BTC";
  }
  return "";
}

export function resolveHoldingAssetClass(input: {
  symbol: string;
  metadataAssetClass?: AssetClass;
  userInstrumentAssetClass?: AssetClass;
  existingAssetClass?: AssetClass;
  /** Credit cards win over metadata, user instruments, and symbol fallback. */
  accountType?: string | null;
}): AssetClass {
  // Cards are liabilities: never cash (EUR symbol) and never equity —
  // even when a user instrument or import metadata says cash/other.
  if (input.accountType === "credit_card") return "other";
  if (input.metadataAssetClass) return input.metadataAssetClass;
  if (input.userInstrumentAssetClass) return input.userInstrumentAssetClass;
  if (input.existingAssetClass) return input.existingAssetClass;
  if (isLogbookCashSymbol(input.symbol)) return "cash";
  if (isBtcSymbol(input.symbol) || isXbtForkSymbol(input.symbol)) {
    return BITCOIN_ASSET_CLASS;
  }
  return "us_equity";
}
