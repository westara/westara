/**
 * Format Positions column for display (locale-aware BTC amounts).
 * Pure — safe for client + PDF prep.
 */

import { resolveAccountPositionsColumn } from "@/lib/captain/accounts/accounts-positions-column-shared";
import { btcWalletChainOrBitcoin } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import { isBtcWalletAccountType } from "@/lib/captain/accounts/logbook-defaults-shared";
import {
  DEFAULT_FORMAT_LOCALE,
  formatMoney,
  formatQty,
} from "@/lib/captain/core/formatters";

export function formatAccountPositionsColumn(
  input: {
    accountType: string;
    positionCount: number;
    btcQuantity?: number | null;
    xbtQuantity?: number | null;
    network?: string | null;
  },
  formatLocale: string = DEFAULT_FORMAT_LOCALE,
): string {
  const resolved = resolveAccountPositionsColumn(input);
  if (resolved.kind === "dash") return resolved.text;
  if (resolved.kind === "instrument_count") return resolved.text;
  const xbt =
    isBtcWalletAccountType(input.accountType) &&
    btcWalletChainOrBitcoin(input.network) === "xbt";
  // The account is already Bitcoin XBT. The quantity stands alone.
  if (xbt) return formatQty(resolved.value, formatLocale);
  // Compact unless tiny dust that still passed the materiality gate.
  const precise = Math.abs(resolved.value) < 0.0001;
  return formatMoney(resolved.value, "BTC", precise, formatLocale);
}
