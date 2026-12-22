/**
 * Accounts table “Positions” column — type-aware content (not free accent chrome).
 *
 * - Cash / other: dash (Istwerte live under Events + Value)
 * - BTC wallet / exchange: open BTC quantity
 * - Depot: open instrument count
 */

import { btcWalletChainOrBitcoin } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import { isIlliquidAccountType } from "@/lib/captain/accounts/illiquid-shared";
import {
  accountTypeFeedsActuals,
  isBtcAccountType,
  isBtcWalletAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";

export type AccountPositionsColumnKind =
  | "dash"
  | "instrument_count"
  | "btc_quantity";

export function accountPositionsColumnKind(
  accountType: string,
): AccountPositionsColumnKind {
  if (isIlliquidAccountType(accountType)) return "dash";
  if (accountTypeFeedsActuals(accountType)) return "dash";
  if (isBtcAccountType(accountType)) return "btc_quantity";
  return "instrument_count";
}

/** True when open BTC qty is material enough to show (not dust noise). */
export function isMaterialBtcQuantity(qty: number | null | undefined): boolean {
  return qty != null && Number.isFinite(qty) && Math.abs(qty) >= 1e-12;
}

/**
 * Resolved cell for table / PDF.
 * - dash → "—"
 * - instrument_count → integer string
 * - btc_quantity → raw BTC amount (caller formats), or dash when empty
 */
function openChainQuantity(input: {
  accountType: string;
  network?: string | null;
  btcQuantity?: number | null;
  xbtQuantity?: number | null;
}): number {
  if (
    isBtcWalletAccountType(input.accountType) &&
    btcWalletChainOrBitcoin(input.network) === "xbt"
  ) {
    return Number(input.xbtQuantity ?? 0);
  }
  return Number(input.btcQuantity ?? 0);
}

export function resolveAccountPositionsColumn(input: {
  accountType: string;
  positionCount: number;
  btcQuantity?: number | null;
  xbtQuantity?: number | null;
  network?: string | null;
}):
  | { kind: "dash"; text: "—" }
  | { kind: "instrument_count"; text: string; value: number }
  | { kind: "btc_quantity"; text: null; value: number } {
  const kind = accountPositionsColumnKind(input.accountType);
  if (kind === "dash") {
    return { kind: "dash", text: "—" };
  }
  if (kind === "btc_quantity") {
    const value = openChainQuantity(input);
    if (!isMaterialBtcQuantity(value)) {
      return { kind: "dash", text: "—" };
    }
    // Display open quantity as positive magnitude (ledger sign is for cashflow).
    return { kind: "btc_quantity", text: null, value: Math.abs(value) };
  }
  const value = Math.max(0, Math.trunc(input.positionCount ?? 0));
  return { kind: "instrument_count", text: String(value), value };
}

/** Numeric key for sorting the Positions column (qty for BTC, count for depot). */
export function accountPositionsSortValue(input: {
  accountType: string;
  positionCount: number;
  btcQuantity?: number | null;
  xbtQuantity?: number | null;
  network?: string | null;
}): number {
  const kind = accountPositionsColumnKind(input.accountType);
  if (kind === "dash") return 0;
  if (kind === "btc_quantity") {
    const qty = openChainQuantity(input);
    return Number.isFinite(qty) ? Math.abs(qty) : 0;
  }
  return Math.max(0, Math.trunc(input.positionCount ?? 0));
}
