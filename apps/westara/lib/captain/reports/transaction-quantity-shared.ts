import { isFiatAccountCurrency } from "@/lib/captain/accounts/account-currency-shared";
import {
  isCashAccountType,
  isMembershipAccountType,
} from "@/lib/captain/accounts/logbook-defaults-shared";
import type { TransactionType } from "@/lib/captain/core/types";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/instrument-identity-shared";

/**
 * Giro / pocket cash can open overdrawn. Share and BTC openings stay long.
 * Fiat symbols cover depot cash (EUR, USD, CAD, …) as well as bank_cash.
 */
export function openingBalanceKeepsSign(input: {
  accountType?: string | null;
  symbol?: string | null;
}): boolean {
  if (isMembershipAccountType(input.accountType)) return false;
  if (isCashAccountType(input.accountType)) return true;
  const symbol = input.symbol?.trim() ?? "";
  if (!symbol) return false;
  return isLogbookCashSymbol(symbol) || isFiatAccountCurrency(symbol);
}

/**
 * Normalize transaction stock quantities.
 * Sells are negative. Cash opening balances keep their sign (overdraft).
 * Every other type is a positive magnitude. Idempotent on re-apply.
 */
export function normalizeTransactionQuantity(
  transactionType: TransactionType | string,
  quantity: number,
  options?: { keepOpeningSign?: boolean },
): number {
  if (!Number.isFinite(quantity)) return quantity;
  if (transactionType === "opening_balance" && options?.keepOpeningSign) {
    return quantity;
  }
  const magnitude = Math.abs(quantity);
  if (transactionType === "sell") return -magnitude;
  return magnitude;
}
